import { describe, expect, it } from "vitest";
import {
  createDemoPendingApprovals,
  getAutomationCoverage,
  getAutopilotMonthSummary,
  getRentOutcomeMetrics,
} from "./autopilot-insights";
import { initialAutopilotState, type ScheduledJob, type TaskRun } from "./jobs";
import type { LedgerEntry, Unit } from "./sample-data";

function run(overrides: Partial<TaskRun> = {}): TaskRun {
  return {
    id: "run-1",
    jobId: "job-1",
    idempotencyKey: "task-1",
    kind: "rent-reminder",
    actor: "Propatiz Autopilot",
    landlordId: "ll1",
    property: "Ntinda Court",
    startedAt: "2026-11-10T12:00:00.000Z",
    finishedAt: "2026-11-10T12:00:01.000Z",
    attempt: 1,
    result: "Reminder sent.",
    outcome: "reminder delivered",
    automationMode: "Auto",
    status: "succeeded",
    ...overrides,
  };
}

function queuedJob(
  idempotencyKey: string,
  runAt: string,
  status: ScheduledJob["status"] = "queued",
) {
  return {
    id: `job:${idempotencyKey}`,
    kind: "rent-reminder",
    landlordId: "ll1",
    property: "Ntinda Court",
    runAt,
    idempotencyKey,
    payload: {},
    status,
    attempts: 0,
    maxAttempts: 5,
  } satisfies ScheduledJob;
}

function unit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: "u1",
    unit: "A1",
    property: "Ntinda Court",
    tenant: "Amina",
    phone: "+256772000001",
    rent: 1_000,
    dueDay: 10,
    daysUntilDue: 0,
    paid: false,
    leaseEnds: "Dec 2026",
    ...overrides,
  };
}

function payment(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: "payment-1",
    date: "9 Nov",
    receivedAt: "2026-11-09",
    tenant: "Amina",
    unitId: "u1",
    unit: "A1",
    amount: 1_000,
    method: "MTN Mobile Money",
    reference: "PTZ-001",
    status: "Confirmed",
    rentPeriod: "2026-11",
    monthsCovered: 1,
    ...overrides,
  };
}

describe("Autopilot dashboard insights", () => {
  it("counts completed monthly outcomes and estimates time only for automatic work", () => {
    const state = initialAutopilotState("ll1");
    state.taskRuns = [
      run(),
      run({
        id: "run-2",
        jobId: "job-2",
        idempotencyKey: "task-2",
        kind: "payment-reconciliation",
        outcome: "payment matched automatically",
      }),
      run({
        id: "run-3",
        jobId: "job-3",
        idempotencyKey: "task-3",
        kind: "payment-receipt",
        outcome: "receipt sent",
        automationMode: "Ask me first",
      }),
      run({
        id: "run-4",
        jobId: "job-4",
        idempotencyKey: "task-4",
        kind: "rent-reminder",
        outcome: "message suppressed by opt-out",
      }),
      run({
        id: "run-5",
        jobId: "job-5",
        idempotencyKey: "task-5",
        kind: "tenant-statement",
        outcome: "statement delivered",
        finishedAt: "2026-10-10T12:00:01.000Z",
      }),
    ];

    const summary = getAutopilotMonthSummary(state, new Date("2026-11-30T12:00:00.000Z"), 2);

    expect(summary).toMatchObject({
      month: "2026-11",
      remindersSent: 1,
      paymentsMatchedAutomatically: 1,
      receiptsIssued: 1,
      statementsSent: 0,
      approvalsWaiting: 2,
      estimatedMinutesSaved: 6,
    });
  });

  it("calculates coverage from automated completions and due or waiting work", () => {
    const state = initialAutopilotState("ll1");
    state.taskRuns = [
      run(),
      run({
        id: "run-approved",
        jobId: "job-approved",
        idempotencyKey: "task-approved",
        automationMode: "Ask me first",
      }),
    ];
    state.queue = [
      queuedJob("task-due", "2026-11-30T11:00:00.000Z"),
      queuedJob("task-future", "2026-12-01T11:00:00.000Z"),
      queuedJob("task-waiting", "2026-12-02T11:00:00.000Z", "awaiting-approval"),
    ];

    expect(getAutomationCoverage(state, new Date("2026-11-30T12:00:00.000Z"))).toEqual({
      automatedTasks: 1,
      totalTasks: 4,
      percentage: 25,
    });
  });

  it("compares rent collected by due date and calculates collection delays and arrears", () => {
    const units = [unit(), unit({ id: "u2", unit: "A2", tenant: "Brian", rent: 1_000, dueDay: 5 })];
    const ledger = [
      payment({ id: "oct-late", rentPeriod: "2026-10", receivedAt: "2026-10-15" }),
      payment({ id: "nov-on-time", rentPeriod: "2026-11", receivedAt: "2026-11-09" }),
    ];

    expect(getRentOutcomeMetrics(units, ledger, new Date("2026-11-30T12:00:00.000Z"))).toEqual({
      currentPeriod: "2026-11",
      firstRecordedPeriod: "2026-10",
      currentOnTimePercent: 50,
      firstMonthOnTimePercent: 0,
      averageDaysAfterDue: 2.5,
      currentPeriodOverdue: 1_000,
      previousPeriodOverdue: 1_000,
    });
  });

  it("credits advance payments to covered months and counts them as on time", () => {
    const ledger = [
      payment({
        receivedAt: "2026-11-01",
        amount: 2_000,
        monthsCovered: 2,
        coverageAmounts: [1_000, 1_000],
      }),
    ];

    expect(
      getRentOutcomeMetrics([unit()], ledger, new Date("2026-12-30T12:00:00.000Z")),
    ).toMatchObject({
      currentPeriod: "2026-12",
      currentOnTimePercent: 100,
      averageDaysAfterDue: 0,
      currentPeriodOverdue: 0,
    });
  });

  it("does not present the current month as an historical first-month baseline", () => {
    const metrics = getRentOutcomeMetrics(
      [unit()],
      [payment({ receivedAt: "2026-11-09" })],
      new Date("2026-11-30T12:00:00.000Z"),
    );

    expect(metrics.currentOnTimePercent).toBe(100);
    expect(metrics.firstRecordedPeriod).toBe("2026-11");
    expect(metrics.firstMonthOnTimePercent).toBeNull();
  });

  it("creates clearly marked, approval-gated demo inbox examples", () => {
    const seed = createDemoPendingApprovals(
      new Date("2026-11-30T12:00:00.000Z"),
      "ll1",
      [unit(), unit({ id: "u2", unit: "A2", tenant: "Brian" })],
      [payment({ id: "pending-1", status: "Pending" })],
    );

    expect(seed.approvals.map((item) => item.kind)).toEqual([
      "overdue-notice-draft",
      "rent-review-draft",
      "payment-reconciliation",
    ]);
    expect(seed.approvals.every((item) => item.demoSample && item.status === "pending")).toBe(true);
    expect(seed.queue.every((job) => job.demoSample && job.status === "awaiting-approval")).toBe(
      true,
    );
    expect(seed.queue[0]?.payload["draftText"]).toContain("not an eviction notice");
  });
});
