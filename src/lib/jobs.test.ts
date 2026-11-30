import { describe, expect, it } from "vitest";
import {
  approveAutomationJob,
  buildDueJobs,
  enqueueJobs,
  initialAutopilotState,
  isQuietHours,
  processDueJobs,
  type AutomationContext,
  type ScheduledJob,
} from "@/lib/jobs";

const landlordId = "ll-test";

function reminderJob(runAt = "2026-11-30T12:00:00.000Z"): ScheduledJob {
  return {
    id: "job:reminder:u1:2026-11:due-2",
    kind: "rent-reminder",
    landlordId,
    property: "Ntinda Court",
    unitId: "u1",
    tenantName: "Amina Nakato",
    runAt,
    idempotencyKey: "reminder:u1:2026-11:due-2",
    payload: { unit: "A1", stage: "due-2" },
    status: "queued",
    attempts: 0,
    maxAttempts: 5,
  };
}

function context(now: Date): AutomationContext {
  return {
    landlordId,
    landlordName: "Sample Landlord",
    now,
    units: [
      {
        id: "u1",
        property: "Ntinda Court",
        unit: "A1",
        tenant: "Amina Nakato",
        rent: 500_000,
        dueDay: 1,
        carryForwardBalance: 0,
        balanceOwed: 500_000,
        utilities: 0,
        currentPeriodPaid: false,
      },
    ],
    payments: [],
    complaints: [],
  };
}

describe("automation scheduler", () => {
  it("uses an idempotency key to enqueue a task only once", () => {
    const candidate = reminderJob();
    const queued = enqueueJobs(initialAutopilotState(landlordId), [candidate, candidate]);
    expect(queued.queue).toHaveLength(1);
    const completed = processDueJobs(queued, new Date("2026-11-30T13:00:00.000Z"), () => ({
      result: "Reminder sent.",
      outcome: "reminder delivered",
    }));
    expect(enqueueJobs(completed, [candidate]).queue).toHaveLength(1);
    expect(enqueueJobs(completed, [candidate]).taskRuns).toHaveLength(1);
  });

  it("retries failed work with backoff and eventually records it in dead letters", () => {
    const start = new Date("2026-11-30T12:00:00.000Z");
    const queued = enqueueJobs(initialAutopilotState(landlordId), [
      reminderJob(start.toISOString()),
    ]);
    const first = processDueJobs(queued, start, () => {
      throw new Error("temporary provider error");
    });
    expect(first.queue[0]?.attempts).toBe(1);
    expect(first.taskRuns[0]?.nextAttemptAt).toBe("2026-11-30T12:01:00.000Z");

    let retried = first;
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      const task = retried.queue[0];
      if (!task) throw new Error("Retry task was lost.");
      retried = processDueJobs(retried, new Date(task.runAt), () => {
        throw new Error("provider remains unavailable");
      });
    }
    expect(retried.queue).toHaveLength(0);
    expect(retried.deadLetters).toHaveLength(1);
    expect(retried.taskRuns[0]?.actor).toBe("Propatiz Autopilot");
  });

  it("defers messages during Kampala quiet hours", () => {
    const start = new Date("2026-11-30T18:00:00.000Z");
    expect(isQuietHours(start)).toBe(true);
    const queued = enqueueJobs(initialAutopilotState(landlordId), [
      reminderJob(start.toISOString()),
    ]);
    const deferred = processDueJobs(queued, start, () => {
      throw new Error("A quiet-hour message must not be sent.");
    });
    expect(deferred.taskRuns).toHaveLength(0);
    expect(deferred.queue[0]?.runAt).toBe("2026-12-01T04:00:00.000Z");
  });

  it("stops a reminder when payment was matched before execution", () => {
    const start = new Date("2026-11-30T12:00:00.000Z");
    const queued = enqueueJobs(initialAutopilotState(landlordId), [
      reminderJob(start.toISOString()),
    ]);
    const result = processDueJobs(
      queued,
      start,
      () => {
        throw new Error("Paid tenants must not get a reminder.");
      },
      () => true,
    );
    expect(result.taskRuns[0]?.status).toBe("skipped");
    expect(result.taskRuns[0]?.result).toContain("matched");
  });

  it("requires human approval for overdue notice drafts", () => {
    const now = new Date("2026-10-15T12:00:00.000Z");
    const overdue = buildDueJobs(context(now)).filter((job) => job.kind === "overdue-notice-draft");
    const state = enqueueJobs(initialAutopilotState(landlordId), overdue, now);
    expect(state.approvals[0]?.status).toBe("pending");
    expect(state.queue[0]?.status).toBe("awaiting-approval");
    const approved = approveAutomationJob(state, state.approvals[0]!.id, true, now);
    expect(approved.queue[0]?.status).toBe("queued");
  });
});

describe("overdue reminder integration", () => {
  it("delivers staged reminders and queues a never-auto-sent notice draft at 14 days", () => {
    let state = initialAutopilotState(landlordId);
    const reminders: string[] = [];
    for (let day = 2; day <= 15; day += 1) {
      const now = new Date(`2026-10-${String(day).padStart(2, "0")}T12:00:00.000Z`);
      const due = buildDueJobs(context(now));
      state = enqueueJobs(state, due, now);
      state = processDueJobs(state, now, (job) => {
        reminders.push(String(job.payload["stage"]));
        return {
          result: `Sent ${String(job.payload["stage"])} reminder.`,
          outcome: "reminder delivered",
        };
      });
    }
    expect(reminders).toEqual(["overdue-1", "overdue-3", "overdue-7", "overdue-14"]);
    expect(state.approvals).toHaveLength(1);
    expect(state.approvals[0]?.kind).toBe("overdue-notice-draft");
    expect(state.taskRuns.some((run) => run.kind === "overdue-notice-draft")).toBe(false);
  });
});
