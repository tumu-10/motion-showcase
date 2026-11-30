import type { ScheduledJob } from "../src/lib/jobs";

export type WorkerQueueMessage<T> = {
  body: T;
  attempts: number;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

export type WorkerQueueBatch<T> = {
  messages: WorkerQueueMessage<T>[];
};

export type WorkerQueue<T> = {
  sendBatch(messages: Array<{ body: T }>): Promise<void>;
  send(message: T): Promise<void>;
};

export type WorkerScheduledEvent = {
  scheduledTime: number;
  cron: string;
};

export type WorkerExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
};

export interface AutomationWorkerRepository {
  findDueTasks(at: Date): Promise<ScheduledJob[]>;
  /**
   * Atomically claims the idempotency key, performs the action, records task_runs,
   * and writes the "Propatiz Autopilot" audit entry. Returns false for prior runs.
   */
  executeOnce(job: ScheduledJob, at: Date): Promise<boolean>;
  recordDeadLetter(job: ScheduledJob, reason: string, at: Date): Promise<void>;
}

export function createAutomationWorker(
  repository: AutomationWorkerRepository,
  queue: WorkerQueue<ScheduledJob>,
  deadLetterQueue: WorkerQueue<{ job: ScheduledJob; reason: string; failedAt: string }>,
) {
  return {
    scheduled(event: WorkerScheduledEvent, _environment: unknown, context: WorkerExecutionContext) {
      const at = new Date(event.scheduledTime);
      context.waitUntil(
        repository.findDueTasks(at).then(async (jobs) => {
          for (let offset = 0; offset < jobs.length; offset += 100) {
            await queue.sendBatch(jobs.slice(offset, offset + 100).map((body) => ({ body })));
          }
        }),
      );
    },

    async queue(batch: WorkerQueueBatch<ScheduledJob>) {
      for (const message of batch.messages) {
        try {
          await repository.executeOnce(message.body, new Date());
          message.ack();
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Automation worker task failed.";
          if (message.attempts >= message.body.maxAttempts) {
            const failedAt = new Date();
            await repository.recordDeadLetter(message.body, reason, failedAt);
            await deadLetterQueue.send({
              job: message.body,
              reason,
              failedAt: failedAt.toISOString(),
            });
            message.ack();
          } else {
            message.retry({ delaySeconds: retryDelaySeconds(message.attempts) });
          }
        }
      }
    },
  };
}

export function retryDelaySeconds(attempt: number) {
  const backoff = [60, 300, 900, 3600];
  return backoff[Math.max(0, Math.min(attempt - 1, backoff.length - 1))]!;
}
