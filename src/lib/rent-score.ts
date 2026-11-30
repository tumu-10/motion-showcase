import { addRentPeriodMonths } from "@/lib/rent-accounting";
import type { LedgerEntry } from "@/lib/sample-data";

export const RENT_SCORE_CONFIG = {
  weights: {
    onTimeRate: 50,
    averageDaysLate: 20,
    longestGap: 10,
    historyLength: 10,
    cleanMoveOut: 10,
  },
  averageDaysLateForZero: 10,
  longestGapDaysForZero: 30,
  monthsForFullHistory: 12,
  minimumHistoryMonths: 3,
  upheldComplaintPenalty: 5,
  maximumUpheldComplaintPenalty: 20,
} as const;

export type RentScorePayment = {
  id?: string;
  dueDate: string;
  paidDate: string | null;
  amountDue?: number | undefined;
  amountPaid?: number | undefined;
  disputed?: boolean;
};

export type RentScoreHistory = {
  payments: RentScorePayment[];
  monthsOfHistory: number;
  complaints: Array<{ upheld: boolean; disputed?: boolean }>;
  tenancyCompletedCleanly: boolean | null;
  asOfDate?: string;
};

export type RentScoreSnapshot = {
  score: number;
  band: RentScoreBand;
  reasons: string[];
  monthsOfHistory: number;
  onTimeRate: number | null;
};

export function buildRentScoreHistoryFromLedger({
  ledger,
  unitId,
  tenantName,
  monthlyRent,
  dueDay,
  startDate,
  asOfDate,
  disputedPeriods = [],
  complaints = [],
  tenancyCompletedCleanly = null,
}: {
  ledger: LedgerEntry[];
  unitId: string;
  tenantName: string;
  monthlyRent: number;
  dueDay: number;
  startDate: string;
  asOfDate: string;
  disputedPeriods?: string[];
  complaints?: RentScoreHistory["complaints"];
  tenancyCompletedCleanly?: boolean | null;
}): RentScoreHistory {
  const startPeriod = startDate.slice(0, 7);
  const endPeriod = asOfDate.slice(0, 7);
  const periods: string[] = [];
  for (let period = startPeriod; period <= endPeriod; period = addRentPeriodMonths(period, 1)) {
    periods.push(period);
  }
  const payments = ledger
    .filter(
      (entry) =>
        entry.unitId === unitId &&
        entry.tenant === tenantName &&
        entry.status === "Confirmed" &&
        entry.entryType !== "opening-balance" &&
        entry.amount > 0,
    )
    .flatMap((entry) => {
      const amounts =
        entry.coverageAmounts ??
        (entry.monthsCovered > 1
          ? Array.from({ length: entry.monthsCovered }, () => entry.amount / entry.monthsCovered)
          : [entry.amount]);
      return amounts.map((amount, index) => ({
        period: addRentPeriodMonths(entry.rentPeriod, index),
        amount,
        paidDate: entry.receivedAt,
        disputed: disputedPeriods.includes(addRentPeriodMonths(entry.rentPeriod, index)),
      }));
    })
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => a.paidDate.localeCompare(b.paidDate));

  const rentRecords = periods.map((period) => {
    const [year, month] = period.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year ?? 0, month ?? 1, 0)).getUTCDate();
    const dueDate = `${period}-${String(Math.min(dueDay, lastDay)).padStart(2, "0")}`;
    const periodPayments = payments.filter((payment) => payment.period === period);
    const disputed = disputedPeriods.includes(period);
    const totalPaid = periodPayments.reduce((sum, payment) => sum + payment.amount, 0);
    let remaining = monthlyRent;
    let paidDate: string | null = null;
    for (const payment of periodPayments) {
      remaining -= payment.amount;
      if (remaining <= 0) {
        paidDate = payment.paidDate;
        break;
      }
    }
    return {
      id: period,
      dueDate,
      paidDate: totalPaid >= monthlyRent ? paidDate : null,
      amountDue: monthlyRent,
      amountPaid: Math.min(totalPaid, monthlyRent),
      ...(disputed ? { disputed: true } : {}),
    };
  });

  return {
    payments: rentRecords,
    monthsOfHistory: periods.length,
    complaints,
    tenancyCompletedCleanly,
    asOfDate,
  };
}

export function buildRentScoreSnapshotFromRecords({
  tenancyId,
  unitId,
  tenantName,
  ledger,
  units,
  tenancies,
  disputes,
  terminations,
  asOfDate,
}: {
  tenancyId: string;
  unitId: string | null;
  tenantName: string;
  ledger: LedgerEntry[];
  units: Array<{ id: string; rent: number; dueDay?: number | undefined }>;
  tenancies: Array<{
    id: string;
    unitId: string;
    tenantName: string;
    monthlyRent: number;
    dueDay: number;
    startDate: string;
  }>;
  disputes: Array<{ tenancyId: string; recordId: string; status: string }>;
  terminations: Array<{
    tenancyId: string;
    status: string;
    amountOwed: number;
    disputes: unknown[];
  }>;
  asOfDate: string;
}): RentScoreSnapshot | null {
  if (!unitId) return null;
  const unit = units.find((item) => item.id === unitId);
  if (!unit) return null;
  const tenancy = tenancies.find((item) => item.id === tenancyId);
  const earliestPeriod = ledger
    .filter((entry) => entry.unitId === unitId && entry.tenant === tenantName)
    .map((entry) => entry.rentPeriod)
    .sort()
    .at(0);
  const completedTermination = terminations.find(
    (item) => item.tenancyId === tenancyId && item.status === "completed",
  );
  const history = buildRentScoreHistoryFromLedger({
    ledger,
    unitId,
    tenantName,
    monthlyRent: tenancy?.monthlyRent ?? unit.rent,
    dueDay: tenancy?.dueDay ?? unit.dueDay ?? 1,
    startDate: tenancy?.startDate ?? `${earliestPeriod ?? asOfDate.slice(0, 7)}-01`,
    asOfDate,
    disputedPeriods: disputes
      .filter(
        (dispute) =>
          dispute.tenancyId === tenancyId &&
          (dispute.status === "pending" || dispute.status === "upheld"),
      )
      .map((dispute) => dispute.recordId),
    complaints: [],
    tenancyCompletedCleanly: completedTermination
      ? completedTermination.amountOwed === 0 && completedTermination.disputes.length === 0
      : null,
  });
  const result = computeRentScore(history);
  return {
    score: result.score,
    band: result.band,
    reasons: result.reasons,
    monthsOfHistory: result.metrics.monthsOfHistory,
    onTimeRate: result.metrics.onTimeRate,
  };
}

export type RentScoreBand = "Excellent" | "Good" | "Fair" | "Building" | "Not enough history";

export type RentScoreResult = {
  score: number;
  band: RentScoreBand;
  reasons: string[];
  metrics: {
    onTimeRate: number | null;
    averageDaysLate: number | null;
    longestGapDays: number | null;
    monthsOfHistory: number;
    upheldComplaints: number;
    includedPayments: number;
  };
};

const DAY_MS = 86_400_000;

export function computeRentScore(history: RentScoreHistory): RentScoreResult {
  if (!Number.isFinite(history.monthsOfHistory) || history.monthsOfHistory < 0) {
    throw new RangeError("Months of history must be a non-negative number.");
  }
  const asOfDate = parseDate(history.asOfDate ?? getLatestHistoryDate(history.payments));
  const payments = history.payments
    .filter((payment) => !payment.disputed)
    .filter((payment) => parseDate(payment.dueDate) <= asOfDate)
    .map((payment) => ({
      ...payment,
      lateDays: payment.paidDate
        ? Math.max(
            0,
            Math.floor((parseDate(payment.paidDate) - parseDate(payment.dueDate)) / DAY_MS),
          )
        : Math.max(0, Math.floor((asOfDate - parseDate(payment.dueDate)) / DAY_MS)),
    }));

  const onTimeCount = payments.filter(
    (payment) => payment.paidDate !== null && payment.lateDays === 0,
  ).length;
  const onTimeRate = payments.length ? onTimeCount / payments.length : null;
  const averageDaysLate = payments.length
    ? payments.reduce((sum, payment) => sum + payment.lateDays, 0) / payments.length
    : null;
  const longestGapDays = payments.length
    ? Math.max(...payments.map((payment) => payment.lateDays))
    : null;
  const upheldComplaints = history.complaints.filter(
    (complaint) => complaint.upheld && !complaint.disputed,
  ).length;
  const { weights } = RENT_SCORE_CONFIG;

  const onTimePoints = (onTimeRate ?? 0) * weights.onTimeRate;
  const averageLatePoints =
    averageDaysLate === null
      ? 0
      : Math.max(0, 1 - averageDaysLate / RENT_SCORE_CONFIG.averageDaysLateForZero) *
        weights.averageDaysLate;
  const longestGapPoints =
    longestGapDays === null
      ? 0
      : Math.max(0, 1 - longestGapDays / RENT_SCORE_CONFIG.longestGapDaysForZero) *
        weights.longestGap;
  const historyPoints =
    Math.min(history.monthsOfHistory / RENT_SCORE_CONFIG.monthsForFullHistory, 1) *
    weights.historyLength;
  const cleanMoveOutPoints =
    history.tenancyCompletedCleanly === null
      ? weights.cleanMoveOut / 2
      : history.tenancyCompletedCleanly
        ? weights.cleanMoveOut
        : 0;
  const complaintPenalty = Math.min(
    upheldComplaints * RENT_SCORE_CONFIG.upheldComplaintPenalty,
    RENT_SCORE_CONFIG.maximumUpheldComplaintPenalty,
  );
  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        onTimePoints +
          averageLatePoints +
          longestGapPoints +
          historyPoints +
          cleanMoveOutPoints -
          complaintPenalty,
      ),
    ),
  );

  const reasons = buildReasons({
    onTimeCount,
    paymentCount: payments.length,
    averageDaysLate,
    longestGapDays,
    monthsOfHistory: history.monthsOfHistory,
    cleanMoveOut: history.tenancyCompletedCleanly,
    upheldComplaints,
    complaintPenalty,
  });

  return {
    score,
    band:
      history.monthsOfHistory < RENT_SCORE_CONFIG.minimumHistoryMonths
        ? "Not enough history"
        : score >= 85
          ? "Excellent"
          : score >= 70
            ? "Good"
            : score >= 50
              ? "Fair"
              : "Building",
    reasons,
    metrics: {
      onTimeRate,
      averageDaysLate,
      longestGapDays,
      monthsOfHistory: history.monthsOfHistory,
      upheldComplaints,
      includedPayments: payments.length,
    },
  };
}

function buildReasons({
  onTimeCount,
  paymentCount,
  averageDaysLate,
  longestGapDays,
  monthsOfHistory,
  cleanMoveOut,
  upheldComplaints,
  complaintPenalty,
}: {
  onTimeCount: number;
  paymentCount: number;
  averageDaysLate: number | null;
  longestGapDays: number | null;
  monthsOfHistory: number;
  cleanMoveOut: boolean | null;
  upheldComplaints: number;
  complaintPenalty: number;
}) {
  const reasons: Array<{ priority: number; text: string }> = [];
  if (paymentCount > 0) {
    const rate = Math.round((onTimeCount / paymentCount) * 100);
    reasons.push({
      priority: RENT_SCORE_CONFIG.weights.onTimeRate * (1 - rate / 100) || 0.1,
      text: `${rate}% of recorded rent due dates were paid on time.`,
    });
  } else {
    reasons.push({ priority: 50, text: "No rent payments are recorded yet." });
  }
  if (averageDaysLate !== null) {
    reasons.push({
      priority:
        RENT_SCORE_CONFIG.weights.averageDaysLate *
        Math.min(averageDaysLate / RENT_SCORE_CONFIG.averageDaysLateForZero, 1),
      text: averageDaysLate
        ? `Payments were an average of ${roundDays(averageDaysLate)} days late.`
        : "Recorded payments were on time or early.",
    });
  }
  if (longestGapDays !== null) {
    reasons.push({
      priority:
        RENT_SCORE_CONFIG.weights.longestGap *
        Math.min(longestGapDays / RENT_SCORE_CONFIG.longestGapDaysForZero, 1),
      text: longestGapDays
        ? `The longest delay after a due date was ${longestGapDays} days.`
        : "There was no delay after a recorded due date.",
    });
  }
  reasons.push({
    priority:
      RENT_SCORE_CONFIG.weights.historyLength *
      (1 - Math.min(monthsOfHistory / RENT_SCORE_CONFIG.monthsForFullHistory, 1)),
    text: `${monthsOfHistory} month${monthsOfHistory === 1 ? "" : "s"} of rent history are recorded.`,
  });
  if (cleanMoveOut !== null) {
    reasons.push({
      priority: cleanMoveOut ? 0.1 : RENT_SCORE_CONFIG.weights.cleanMoveOut,
      text: cleanMoveOut
        ? "The last tenancy ended without outstanding charges."
        : "The last tenancy did not end cleanly.",
    });
  } else {
    reasons.push({ priority: 0.1, text: "No completed tenancy is recorded yet." });
  }
  if (upheldComplaints > 0) {
    reasons.push({
      priority: complaintPenalty,
      text: `${upheldComplaints} upheld complaint${upheldComplaints === 1 ? "" : "s"} reduced the score by ${complaintPenalty} points.`,
    });
  } else {
    reasons.push({ priority: 0.1, text: "No upheld complaints are recorded." });
  }
  return reasons
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3)
    .map((reason) => reason.text);
}

function roundDays(days: number) {
  return Math.round(days * 10) / 10;
}

function getLatestHistoryDate(payments: RentScorePayment[]) {
  const dates = payments.flatMap((payment) => [
    payment.dueDate,
    ...(payment.paidDate ? [payment.paidDate] : []),
  ]);
  return dates.sort().at(-1) ?? "1970-01-01";
}

function parseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError(`Invalid rent score date: ${value}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`Invalid rent score date: ${value}`);
  }
  return date.getTime();
}
