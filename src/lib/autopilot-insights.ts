import type {
  AutomationApproval,
  AutomationKind,
  AutopilotState,
  ScheduledJob,
  TaskRun,
} from "@/lib/jobs";
import { MAX_ANNUAL_RENT_INCREASE_PCT } from "@/lib/legal";
import { formatUGX } from "@/lib/rent";
import type { LedgerEntry, Unit } from "@/lib/sample-data";

export const AUTOPILOT_TIME_SAVED_MINUTES: Readonly<Record<AutomationKind, number>> = {
  "rent-invoice": 3,
  "rent-reminder": 2,
  "payment-receipt": 2,
  "tenant-statement": 5,
  "owner-report": 10,
  "payment-reconciliation": 4,
  "overdue-notice-draft": 10,
  "lease-ending-alert": 2,
  "rent-review-draft": 8,
  "vacancy-listing": 6,
  "vacancy-waitlist-notice": 3,
  "maintenance-acknowledgement": 3,
  "maintenance-sla-nudge": 2,
  "maintenance-resolution-check": 2,
  "deposit-refund-reminder": 2,
  "daily-digest": 5,
};

export type AutopilotMonthSummary = {
  month: string;
  remindersSent: number;
  paymentsMatchedAutomatically: number;
  receiptsIssued: number;
  statementsSent: number;
  complaintsTriaged: number;
  approvalsWaiting: number;
  estimatedMinutesSaved: number;
  taskCountsByKind: Partial<Record<AutomationKind, number>>;
};

export type AutomationCoverage = {
  automatedTasks: number;
  totalTasks: number;
  percentage: number | null;
};

export type RentOutcomeMetrics = {
  currentPeriod: string;
  firstRecordedPeriod: string | null;
  currentOnTimePercent: number | null;
  firstMonthOnTimePercent: number | null;
  averageDaysAfterDue: number | null;
  currentPeriodOverdue: number;
  previousPeriodOverdue: number;
};

export function createDemoTaskRuns(now: Date, landlordId: string): TaskRun[] {
  const kampala = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const todayStart =
    Date.UTC(kampala.getUTCFullYear(), kampala.getUTCMonth(), kampala.getUTCDate()) -
    3 * 60 * 60 * 1000;
  const baseTime = Math.max(now.getTime(), todayStart + 60_000);
  const samples: Array<{
    kind: AutomationKind;
    outcome: string;
    result: string;
    automationMode?: "Auto" | "Ask me first";
    status?: TaskRun["status"];
  }> = [
    ...Array.from({ length: 7 }, () => ({
      kind: "rent-reminder" as const,
      outcome: "reminder delivered",
      result: "Simulated rent reminder delivered to a tenant.",
    })),
    ...Array.from({ length: 3 }, () => ({
      kind: "payment-reconciliation" as const,
      outcome: "payment matched automatically",
      result: "Simulated incoming payment matched to a tenant and unit.",
    })),
    ...Array.from({ length: 8 }, () => ({
      kind: "payment-receipt" as const,
      outcome: "receipt sent",
      result: "Simulated receipt prepared after a confirmed payment.",
    })),
    ...Array.from({ length: 2 }, () => ({
      kind: "tenant-statement" as const,
      outcome: "statement delivered",
      result: "Simulated monthly tenant statement prepared.",
    })),
    ...Array.from({ length: 2 }, () => ({
      kind: "maintenance-acknowledgement" as const,
      outcome: "complaint acknowledged",
      result: "Simulated new complaint acknowledged and assigned.",
    })),
    {
      kind: "overdue-notice-draft",
      outcome: "approval required",
      result: "A sample notice draft is waiting for landlord review; it was not sent.",
      automationMode: "Ask me first",
    },
    {
      kind: "maintenance-sla-nudge",
      outcome: "delivery failed",
      result: "A sample SLA nudge failed and would be retried.",
      status: "failed",
    },
  ];

  return samples.map((sample, index) => {
    const finishedAt = new Date(baseTime - index * 1_000).toISOString();
    const id = `demo-sample-run-${index + 1}`;
    return {
      id,
      jobId: `demo-sample-job-${index + 1}`,
      idempotencyKey: `demo-sample-task-${index + 1}`,
      kind: sample.kind,
      actor: "Propatiz Autopilot",
      landlordId,
      property: index % 2 === 0 ? "Ntinda Court" : "Kololo Heights",
      startedAt: finishedAt,
      finishedAt,
      attempt: 1,
      result: sample.result,
      outcome: sample.outcome,
      automationMode: sample.automationMode ?? "Auto",
      rule: "Illustrative demo scenario; this sample was not executed or delivered.",
      status: sample.status ?? "succeeded",
      demoSample: true,
    };
  });
}

export function createDemoPendingApprovals(
  now: Date,
  landlordId: string,
  units: Unit[],
  ledger: LedgerEntry[],
): { queue: ScheduledJob[]; approvals: AutomationApproval[] } {
  const period = kampalaDate(now).slice(0, 7);
  const occupied = units.filter((unit) => unit.tenant);
  const overdueUnit = occupied[0];
  const reviewUnit = occupied[1] ?? overdueUnit;
  const pendingPayment = ledger.find(
    (entry) => entry.status === "Pending" && entry.entryType !== "opening-balance",
  );
  const paymentUnit = pendingPayment
    ? units.find((unit) => unit.id === pendingPayment.unitId)
    : undefined;
  const candidates: Array<{
    kind: AutomationKind;
    key: string;
    property: string;
    unit?: Unit;
    tenantName?: string;
    payload: ScheduledJob["payload"];
    summary: string;
  }> = [];

  if (overdueUnit?.tenant) {
    candidates.push({
      kind: "overdue-notice-draft",
      key: "demo-approval:overdue-notice",
      property: overdueUnit.property,
      unit: overdueUnit,
      tenantName: overdueUnit.tenant,
      payload: {
        unit: overdueUnit.unit,
        period,
        balance: overdueUnit.rent,
        action: "draft-only",
        draftText:
          "Sample draft only: confirm the rent balance and tenancy details before sending. This is not an eviction notice.",
      },
      summary: `Sample overdue notice draft · ${overdueUnit.property} · ${overdueUnit.unit}`,
    });
  }

  if (reviewUnit?.tenant) {
    const maxRent = Math.round(reviewUnit.rent * (1 + MAX_ANNUAL_RENT_INCREASE_PCT / 100));
    candidates.push({
      kind: "rent-review-draft",
      key: "demo-approval:rent-review",
      property: reviewUnit.property,
      unit: reviewUnit,
      tenantName: reviewUnit.tenant,
      payload: {
        unit: reviewUnit.unit,
        eligibleAt: period,
        capPercent: MAX_ANNUAL_RENT_INCREASE_PCT,
        maxRent,
        action: "draft-only",
        draftText:
          "Sample rent-review draft: review the proposed rent, lease terms and notice requirements before sending.",
      },
      summary: `Sample rent increase proposal · ${reviewUnit.property} · ${reviewUnit.unit}`,
    });
  }

  if (pendingPayment && paymentUnit) {
    candidates.push({
      kind: "payment-reconciliation",
      key: `demo-approval:payment:${pendingPayment.id}`,
      property: paymentUnit.property,
      unit: paymentUnit,
      tenantName: pendingPayment.tenant,
      payload: {
        unit: paymentUnit.unit,
        paymentId: pendingPayment.id,
        amount: pendingPayment.amount,
        reference: pendingPayment.reference,
        period: pendingPayment.rentPeriod,
        suggestedUnitId: null,
        action: "suggest-match",
      },
      summary: `Sample unmatched payment · ${pendingPayment.reference} · ${formatUGX(pendingPayment.amount)}`,
    });
  }

  const queue = candidates.map((candidate) => ({
    id: `job:${candidate.key}`,
    kind: candidate.kind,
    landlordId,
    property: candidate.property,
    ...(candidate.unit ? { unitId: candidate.unit.id } : {}),
    ...(candidate.tenantName ? { tenantName: candidate.tenantName } : {}),
    runAt: now.toISOString(),
    idempotencyKey: candidate.key,
    payload: candidate.payload,
    automationMode: "Ask me first" as const,
    demoSample: true,
    status: "awaiting-approval" as const,
    attempts: 0,
    maxAttempts: 5,
  }));
  const approvals = candidates.map((candidate) => ({
    id: `approval:${candidate.key}`,
    jobId: `job:${candidate.key}`,
    kind: candidate.kind,
    property: candidate.property,
    ...(candidate.tenantName ? { tenantName: candidate.tenantName } : {}),
    summary: candidate.summary,
    createdAt: now.toISOString(),
    demoSample: true,
    status: "pending" as const,
  }));

  return { queue, approvals };
}

export function getAutopilotMonthSummary(
  state: AutopilotState,
  now: Date,
  pendingExpenseCount = 0,
): AutopilotMonthSummary {
  const month = kampalaDate(now).slice(0, 7);
  const monthRuns = state.taskRuns.filter(
    (run) => kampalaDate(new Date(run.finishedAt)).slice(0, 7) === month,
  );
  const successfulRuns = monthRuns.filter((run) => isSuccessfulAction(run));
  const taskCountsByKind: Partial<Record<AutomationKind, number>> = {};
  const automaticallyHandledRuns = successfulRuns.filter(
    (run) => run.automationMode !== "Ask me first" && !hasApprovalForRun(state, run),
  );

  for (const run of automaticallyHandledRuns) {
    taskCountsByKind[run.kind] = (taskCountsByKind[run.kind] ?? 0) + 1;
  }

  return {
    month,
    remindersSent: successfulRuns.filter(
      (run) => run.kind === "rent-reminder" && run.outcome === "reminder delivered",
    ).length,
    paymentsMatchedAutomatically: successfulRuns.filter(
      (run) =>
        run.kind === "payment-reconciliation" && run.outcome === "payment matched automatically",
    ).length,
    receiptsIssued: successfulRuns.filter(
      (run) => run.kind === "payment-receipt" && run.outcome === "receipt sent",
    ).length,
    statementsSent: successfulRuns.filter(
      (run) => run.kind === "tenant-statement" && run.outcome === "statement delivered",
    ).length,
    complaintsTriaged: successfulRuns.filter(
      (run) =>
        run.kind === "maintenance-acknowledgement" && run.outcome === "complaint acknowledged",
    ).length,
    approvalsWaiting:
      state.approvals.filter((approval) => approval.status === "pending").length +
      pendingExpenseCount,
    estimatedMinutesSaved: Object.entries(taskCountsByKind).reduce(
      (sum, [kind, count]) =>
        sum + (count ?? 0) * AUTOPILOT_TIME_SAVED_MINUTES[kind as AutomationKind],
      0,
    ),
    taskCountsByKind,
  };
}

export function getAutomationCoverage(state: AutopilotState, now: Date): AutomationCoverage {
  const keys = new Set<string>();
  const latestRunByKey = new Map<string, TaskRun>();

  for (const run of state.taskRuns) {
    keys.add(run.idempotencyKey);
    const existing = latestRunByKey.get(run.idempotencyKey);
    if (!existing || run.finishedAt > existing.finishedAt) {
      latestRunByKey.set(run.idempotencyKey, run);
    }
  }

  for (const job of state.queue) {
    const due = new Date(job.runAt).getTime() <= now.getTime();
    if (
      job.status === "awaiting-approval" ||
      ["completed", "failed", "skipped"].includes(job.status) ||
      (job.status === "queued" && due)
    ) {
      keys.add(job.idempotencyKey);
    }
  }

  const automatedKeys = new Set(
    [...latestRunByKey.entries()]
      .filter(
        ([, run]) =>
          run.status === "succeeded" &&
          run.automationMode !== "Ask me first" &&
          !hasApprovalForRun(state, run),
      )
      .map(([key]) => key),
  );

  return {
    automatedTasks: automatedKeys.size,
    totalTasks: keys.size,
    percentage: keys.size === 0 ? null : Math.round((automatedKeys.size / keys.size) * 100),
  };
}

export function getRentOutcomeMetrics(
  units: Unit[],
  ledger: LedgerEntry[],
  now: Date,
): RentOutcomeMetrics {
  const today = kampalaDate(now);
  const currentPeriod = today.slice(0, 7);
  const periods = ledger
    .filter((entry) => entry.entryType !== "opening-balance" && isPeriod(entry.rentPeriod))
    .map((entry) => entry.rentPeriod)
    .sort();
  const firstRecordedPeriod = periods[0] ?? null;
  const occupiedUnits = units.filter((unit) => unit.tenant);
  const currentOnTimePercent = onTimeRate(occupiedUnits, ledger, currentPeriod, today);
  const firstMonthOnTimePercent =
    firstRecordedPeriod && firstRecordedPeriod < currentPeriod
    ? onTimeRate(
        occupiedUnits,
        ledger,
        firstRecordedPeriod,
        `${firstRecordedPeriod}-${daysInMonth(firstRecordedPeriod)}`,
      )
    : null;
  const previousPeriod = shiftPeriod(currentPeriod, -1);
  const previousMonthDay = Math.min(Number(today.slice(8)), daysInMonth(previousPeriod));
  const previousAsOf = `${previousPeriod}-${String(previousMonthDay).padStart(2, "0")}`;

  return {
    currentPeriod,
    firstRecordedPeriod,
    currentOnTimePercent,
    firstMonthOnTimePercent,
    averageDaysAfterDue: averageDaysAfterDue(occupiedUnits, ledger, today),
    currentPeriodOverdue: overdueForPeriod(occupiedUnits, ledger, currentPeriod, today),
    previousPeriodOverdue: overdueForPeriod(occupiedUnits, ledger, previousPeriod, previousAsOf),
  };
}

function isSuccessfulAction(run: TaskRun) {
  return (
    run.status === "succeeded" &&
    !run.outcome.toLowerCase().includes("suppressed") &&
    !run.outcome.toLowerCase().includes("failed")
  );
}

function hasApprovalForRun(state: AutopilotState, run: TaskRun) {
  return state.approvals.some((approval) => approval.jobId === run.jobId);
}

function onTimeRate(units: Unit[], ledger: LedgerEntry[], period: string, asOf: string) {
  let rentDue = 0;
  let rentCollectedOnTime = 0;

  for (const unit of units) {
    const dueDate = dueDateForPeriod(period, unit.dueDay ?? 1);
    if (dueDate > asOf) continue;
    rentDue += unit.rent;
    rentCollectedOnTime += Math.min(
      unit.rent,
      creditsForPeriod(unit, ledger, period)
        .filter((credit) => credit.date <= dueDate)
        .reduce((sum, credit) => sum + credit.amount, 0),
    );
  }

  return rentDue === 0 ? null : Math.round((rentCollectedOnTime / rentDue) * 100);
}

function averageDaysAfterDue(units: Unit[], ledger: LedgerEntry[], asOf: string) {
  const periods = new Set([
    ...ledger
      .filter((entry) => entry.entryType !== "opening-balance" && isPeriod(entry.rentPeriod))
      .map((entry) => entry.rentPeriod),
    asOf.slice(0, 7),
  ]);
  const delays: number[] = [];

  for (const period of periods) {
    for (const unit of units) {
      const dueDate = dueDateForPeriod(period, unit.dueDay ?? 1);
      if (dueDate > asOf) continue;
      const credits = creditsForPeriod(unit, ledger, period).sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      let total = 0;
      const paidInFull = credits.find((credit) => {
        total += credit.amount;
        return total >= unit.rent;
      });
      if (paidInFull) {
        delays.push(Math.max(0, dateDifferenceDays(dueDate, paidInFull.date)));
      }
    }
  }

  return delays.length === 0
    ? null
    : Math.round((delays.reduce((sum, value) => sum + value, 0) / delays.length) * 10) / 10;
}

function overdueForPeriod(units: Unit[], ledger: LedgerEntry[], period: string, asOf: string) {
  return units.reduce((sum, unit) => {
    const dueDate = dueDateForPeriod(period, unit.dueDay ?? 1);
    if (dueDate > asOf) return sum;
    const credited = creditsForPeriod(unit, ledger, period)
      .filter((credit) => credit.date <= asOf)
      .reduce((total, credit) => total + credit.amount, 0);
    return sum + Math.max(0, unit.rent - credited);
  }, 0);
}

function creditsForPeriod(unit: Unit, ledger: LedgerEntry[], period: string) {
  return ledger.flatMap((entry) => {
    if (
      entry.entryType === "opening-balance" ||
      entry.unitId !== unit.id ||
      entry.tenant !== unit.tenant ||
      entry.status !== "Confirmed" ||
      !isPeriod(entry.rentPeriod)
    ) {
      return [];
    }
    const offset = periodDifference(entry.rentPeriod, period);
    if (offset < 0 || offset >= entry.monthsCovered) return [];
    return [
      {
        amount:
          entry.coverageAmounts?.[offset] ??
          Math.floor(entry.amount / Math.max(1, entry.monthsCovered)),
        date: datePart(entry.receivedAt),
      },
    ];
  });
}

function dueDateForPeriod(period: string, dueDay: number) {
  return `${period}-${String(Math.min(Math.max(1, dueDay), daysInMonth(period))).padStart(2, "0")}`;
}

function daysInMonth(period: string) {
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year!, month!, 0)).getUTCDate();
}

function periodDifference(from: string, to: string) {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  return (toYear! - fromYear!) * 12 + toMonth! - fromMonth!;
}

function shiftPeriod(period: string, by: number) {
  const [year, month] = period.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1 + by, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

function dateDifferenceDays(from: string, to: string) {
  return Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

function datePart(value: string) {
  return value.slice(0, 10);
}

function isPeriod(value: string) {
  return /^\d{4}-\d{2}$/.test(value);
}

function kampalaDate(date: Date) {
  return new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
