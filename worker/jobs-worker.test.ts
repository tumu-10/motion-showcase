import { describe, expect, it, vi } from "vitest";
import {
  createAutomationWorker,
  retryDelaySeconds,
  type AutomationWorkerRepository,
  type WorkerQueue,
} from "./jobs-worker";
import type { ScheduledJob } from "../src/lib/jobs";

const job: ScheduledJob = {
  id: "job:test",
  kind: "rent-reminder",
  landlordId: "ll1",
  property: "Ntinda Court",
  runAt: "2026-11-30T12:00:00.000Z",
  idempotencyKey: "reminder:u1:2026-11:due-2",
  payload: {},
  status: "queued",
  attempts: 0,
  maxAttempts: 5,
};

function queueMock<T>(): WorkerQueue<T> & { sent: T[] } {
  const sent: T[] = [];
  return {
    sent,
    send: vi.fn(async (value: T) => {
      sent.push(value);
    }),
    sendBatch: vi.fn(async (messages: Array<{ body: T }>) => {
      sent.push(...messages.map((message) => message.body));
    }),
  };
}

describe("Cloudflare worker adapter", () => {
  it("enqueues scheduled work from the Cron Trigger", async () => {
    const repository: AutomationWorkerRepository = {
      findDueTasks: vi.fn(async () => [job]),
      executeOnce: vi.fn(async () => true),
      recordDeadLetter: vi.fn(async () => undefined),
    };
    const queue = queueMock<ScheduledJob>();
    const deadLetterQueue = queueMock<{ job: ScheduledJob; reason: string; failedAt: string }>();
    const worker = createAutomationWorker(repository, queue, deadLetterQueue);
    let scheduledWork: Promise<unknown> | undefined;
    worker.scheduled(
      { scheduledTime: Date.parse("2026-11-30T12:00:00.000Z"), cron: "*/5 * * * *" },
      {},
      { waitUntil: (promise) => (scheduledWork = promise) },
    );
    await scheduledWork;
    expect(queue.sendBatch).toHaveBeenCalledOnce();
    expect(queue.sent).toEqual([job]);
  });

  it("asks Cloudflare Queues to retry failures with exponential backoff", async () => {
    const repository: AutomationWorkerRepository = {
      findDueTasks: vi.fn(async () => []),
      executeOnce: vi.fn(async () => {
        throw new Error("temporary storage failure");
      }),
      recordDeadLetter: vi.fn(async () => undefined),
    };
    const worker = createAutomationWorker(
      repository,
      queueMock<ScheduledJob>(),
      queueMock<{ job: ScheduledJob; reason: string; failedAt: string }>(),
    );
    const retry = vi.fn();
    const ack = vi.fn();
    await worker.queue({ messages: [{ body: job, attempts: 2, retry, ack }] });
    expect(retry).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(ack).not.toHaveBeenCalled();
  });

  it("moves exhausted jobs to the dead-letter queue", async () => {
    const repository: AutomationWorkerRepository = {
      findDueTasks: vi.fn(async () => []),
      executeOnce: vi.fn(async () => {
        throw new Error("permanent failure");
      }),
      recordDeadLetter: vi.fn(async () => undefined),
    };
    const deadLetterQueue = queueMock<{ job: ScheduledJob; reason: string; failedAt: string }>();
    const worker = createAutomationWorker(repository, queueMock<ScheduledJob>(), deadLetterQueue);
    const ack = vi.fn();
    const retry = vi.fn();
    await worker.queue({ messages: [{ body: job, attempts: 5, retry, ack }] });
    expect(repository.recordDeadLetter).toHaveBeenCalledOnce();
    expect(deadLetterQueue.sent).toHaveLength(1);
    expect(ack).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
  });

  it("uses bounded retry delays", () => {
    expect([1, 2, 3, 4, 9].map(retryDelaySeconds)).toEqual([60, 300, 900, 3600, 3600]);
  });
});
