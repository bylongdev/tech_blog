/** Publishes queue jobs with optional fail-fast delivery for database-locked recovery. */
import { Queue, type Job } from "bullmq";
import { redisConfig } from "./connection.js";

// Leave time for rollback well before the recovery transaction's 30-second deadline.
const RECOVERY_COMMAND_TIMEOUT_MS = 5_000;

class QueueProducer {
	private readonly queue: Queue;

	/** Opens the named producer and optionally disables deferred recovery command retries.
	 * @param name - Existing BullMQ queue name.
	 * @param failFast - Whether unavailable Redis should fail rather than buffer/replay work.
	 */
	constructor(name: string, private readonly failFast: boolean = false) {
		this.queue = new Queue(name, {
			connection: {
				...redisConfig,
				...(failFast ? {
					enableOfflineQueue: false, autoResendUnfulfilledCommands: false,
					maxRetriesPerRequest: 0, retryStrategy: null,
					connectTimeout: RECOVERY_COMMAND_TIMEOUT_MS, commandTimeout: RECOVERY_COMMAND_TIMEOUT_MS,
				} : {}),
			},
			defaultJobOptions: {
				removeOnComplete: true,
				removeOnFail: true,
			},
		});
		if (failFast) this.queue.on("error", (): void => { console.error("Recovery queue connection failed."); });
	}

	/** Publishes a compatible job using an optional deterministic identity.
	 * @param jobName - Consumer operation name.
	 * @param data - Existing delivery envelope.
	 * @param jobId - Optional deduplication identity.
	 * @returns The published or already-existing BullMQ job.
	 */
	async add(jobName: string, data: unknown, jobId?: string): Promise<Job> {
		try {
			return await this.queue.add(jobName, data, jobId ? { jobId } : undefined);
		} catch (error) {
			// A timed-out command can still be pending in Redis: close its connection
			// before the caller releases the database lock and permits terminal writes.
			if (this.failFast) await this.queue.disconnect();
			throw error;
		}
	}

	/** Looks up retained work without admitting a replacement delivery.
	 * @param jobId - Deterministic job identity.
	 * @returns The existing job, or undefined after it has been removed.
	 */
	async getJob(jobId: string): Promise<Job | undefined> {
		return this.queue.getJob(jobId);
	}

	/** Closes the producer connection.
	 * @returns Completion of connection cleanup.
	 */
	async close(): Promise<void> {
		try {
			await this.queue.close();
		} catch (error) {
			if (!this.failFast) throw error;
			// QUIT cannot be buffered on a disconnected fail-fast client; finish local cleanup.
			await this.queue.disconnect();
			console.warn("Recovery producer disconnected after connection cleanup failed.");
		}
	}
}

export { QueueProducer };
