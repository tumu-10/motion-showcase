import { describe, expect, it } from "vitest";
import {
  buildRentScoreSnapshotFromRecords,
  computeRentScore,
  RENT_SCORE_CONFIG,
} from "@/lib/rent-score";

const history = {
  monthsOfHistory: 12,
  complaints: [],
  tenancyCompletedCleanly: true,
  asOfDate: "2026-11-30",
};

describe("computeRentScore", () => {
  it("uses configured weights and marks short histories as insufficient", () => {
    const result = computeRentScore({
      ...history,
      monthsOfHistory: 0,
      payments: [],
      tenancyCompletedCleanly: null,
    });

    expect(Object.values(RENT_SCORE_CONFIG.weights).reduce((sum, weight) => sum + weight, 0)).toBe(
      100,
    );
    expect(result.score).toBe(5);
    expect(result.band).toBe("Not enough history");
    expect(result.reasons).toHaveLength(3);
  });

  it("counts a missed due payment as late and reports its effect plainly", () => {
    const result = computeRentScore({
      ...history,
      monthsOfHistory: 6,
      payments: [
        { dueDate: "2026-10-01", paidDate: "2026-10-01" },
        { dueDate: "2026-11-01", paidDate: null },
      ],
    });

    expect(result.metrics.onTimeRate).toBe(0.5);
    expect(result.metrics.averageDaysLate).toBe(14.5);
    expect(result.metrics.longestGapDays).toBe(29);
    expect(result.band).toBe("Building");
    expect(result.reasons.join(" ")).toContain("50% of recorded rent due dates were paid on time.");
  });

  it("counts advance payments as on time", () => {
    const result = computeRentScore({
      ...history,
      monthsOfHistory: 12,
      payments: [
        { dueDate: "2026-10-01", paidDate: "2026-09-10" },
        { dueDate: "2026-11-01", paidDate: "2026-10-15" },
      ],
    });

    expect(result.metrics.onTimeRate).toBe(1);
    expect(result.metrics.averageDaysLate).toBe(0);
    expect(result.band).toBe("Excellent");
  });

  it("excludes disputed payments and complaints until they are resolved", () => {
    const disputedOnly = computeRentScore({
      ...history,
      monthsOfHistory: 6,
      payments: [{ id: "p1", dueDate: "2026-11-01", paidDate: null, disputed: true }],
      complaints: [{ upheld: true, disputed: true }],
      tenancyCompletedCleanly: null,
    });
    const noRecords = computeRentScore({
      ...history,
      monthsOfHistory: 6,
      payments: [],
      complaints: [],
      tenancyCompletedCleanly: null,
    });

    expect(disputedOnly.metrics.includedPayments).toBe(0);
    expect(disputedOnly.metrics.upheldComplaints).toBe(0);
    expect(disputedOnly.score).toBe(noRecords.score);
  });

  it("applies a capped penalty only for upheld, undisputed complaints", () => {
    const clean = computeRentScore({ ...history, payments: [] });
    const withComplaint = computeRentScore({
      ...history,
      payments: [],
      complaints: [{ upheld: true }, { upheld: true }, { upheld: true }, { upheld: true }],
    });

    expect(clean.score - withComplaint.score).toBe(RENT_SCORE_CONFIG.maximumUpheldComplaintPenalty);
    expect(withComplaint.reasons.join(" ")).toContain("4 upheld complaints reduced the score");
  });

  it("refreshes shared snapshots as a dispute is filed and resolved", () => {
    const records = {
      tenancyId: "tenancy-1",
      unitId: "unit-1",
      tenantName: "Amina Nakato",
      ledger: [
        {
          id: "payment-1",
          date: "1 Oct",
          receivedAt: "2026-10-01",
          tenant: "Amina Nakato",
          unitId: "unit-1",
          unit: "A1",
          amount: 100,
          method: "Cash" as const,
          reference: "receipt-1",
          status: "Confirmed" as const,
          rentPeriod: "2026-10",
          monthsCovered: 1,
        },
      ],
      units: [{ id: "unit-1", rent: 100, dueDay: 1 }],
      tenancies: [
        {
          id: "tenancy-1",
          unitId: "unit-1",
          tenantName: "Amina Nakato",
          monthlyRent: 100,
          dueDay: 1,
          startDate: "2026-10-01",
        },
      ],
      terminations: [],
      asOfDate: "2026-11-30",
    };
    const pending = buildRentScoreSnapshotFromRecords({
      ...records,
      disputes: [{ tenancyId: "tenancy-1", recordId: "2026-10", status: "pending" }],
    });
    const rejected = buildRentScoreSnapshotFromRecords({
      ...records,
      disputes: [{ tenancyId: "tenancy-1", recordId: "2026-10", status: "rejected" }],
    });

    expect(pending?.onTimeRate).toBe(0);
    expect(rejected?.onTimeRate).toBe(0.5);
  });
});
