import { Queue, Worker, type JobsOptions, type Processor } from "bullmq";
import { env } from "../config/environment.js";
import { logger } from "../config/logger.js";
import { withRetry } from "../resilience/retry.js";

export const RESILIENT_QUEUE_NAMES = ["DEVICE_EVENTS_QUEUE", "REPORT_QUEUE", "NOTIFICATION_QUEUE", "SYSTEM_QUEUE"] as const;
export type ResilientQueueName = typeof RESILIENT_QUEUE_NAMES[number];

const redisUrl = new URL(env.REDIS_URL);
const connectionOptions = {
  host: redisUrl.hostname,
  port: Number(redisUrl.port || (redisUrl.protocol === "rediss:" ? 6380 : 6379)),
  username: redisUrl.username ? decodeURIComponent(redisUrl.username) : undefined,
  password: redisUrl.password ? decodeURIComponent(redisUrl.password) : undefined,
  db: Number(redisUrl.pathname.replace(/^\//, "") || 0),
  tls: redisUrl.protocol === "rediss:" ? {} : undefined,
  maxRetriesPerRequest: null,
  enableOfflineQueue: false,
};

const queues = new Map<string, Queue>();
const workers: Worker[] = [];

export function getResilientQueue(name: ResilientQueueName): Queue {
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: { ...connectionOptions },
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 500 },
        removeOnComplete: { age: 86400, count: 1000 },
        removeOnFail: { age: 604800, count: 5000 },
      },
    });
    queues.set(name, queue);
  }
  return queue;
}

export async function enqueueResilient<T>(
  queueName: ResilientQueueName,
  jobName: string,
  data: T,
  opts?: JobsOptions,
) {
  const queue = getResilientQueue(queueName);
  const jobId = opts?.jobId ?? `${jobName}:${JSON.stringify(data).slice(0, 128)}`;
  return queue.add(jobName, data, { ...opts, jobId });
}

export function registerWorker<T>(queueName: ResilientQueueName, processor: Processor<T>): Worker {
  const worker = new Worker(
    queueName,
    async (job, token) => withRetry(
      () => processor(job, token),
      { maxAttempts: 3, baseDelayMs: 250, maxDelayMs: 10_000, jitter: 0.2 },
    ),
    { connection: { ...connectionOptions }, concurrency: 5 },
  );
  worker.on("failed", (job, error) => {
    logger.error(`[Worker] ${queueName} job ${job?.id ?? "unknown"} failed: ${error.message}`);
  });
  workers.push(worker);
  return worker;
}

export async function closeResilientQueues(): Promise<void> {
  await Promise.all(workers.map((worker) => worker.close()));
  await Promise.all([...queues.values()].map((queue) => queue.close()));
  workers.length = 0;
  queues.clear();
}
