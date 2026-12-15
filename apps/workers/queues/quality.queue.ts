/** Publishes ID-only assessment deliveries with one attempt per BullMQ job. */
import { Queue } from "bullmq";
import type { QualityDelivery } from "@techblog/shared";
import type { QualityDispatch, RegisteredQuality } from "@techblog/database/src/services/quality-assessment.service.js";
import { redisConfig } from "./connection.js";

export const QUALITY_QUEUE = "article-quality";
export const QUALITY_JOB = "assess";

export class QualityQueue {
	private queue: Queue<QualityDelivery, void, typeof QUALITY_JOB> | undefined;

	/** Publishes one snapshot of due or scheduled work.
	 * @param delivery - Registered work and its current reservation count.
	 * @param delay - Optional scheduling delay in milliseconds.
	 * @returns A promise for the publication.
	 */
	async publish(delivery: QualityDispatch, delay = 0): Promise<void> {
		if (!this.queue) {
			this.queue = new Queue(QUALITY_QUEUE, {
				connection: { ...redisConfig, maxRetriesPerRequest: 1, enableOfflineQueue: false, retryStrategy: () => null, autoResendUnfulfilledCommands: false, connectTimeout: 3_000, commandTimeout: 3_000 },
				defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
			});
			this.queue.on("error", () => console.error("Quality producer connection failed."));
		}
		const queue = this.queue;
		try {
			await queue.add(QUALITY_JOB, { assessmentId: delivery.id }, {
				jobId: ["quality", delivery.id, delivery.attempts + 1].join("-"), delay,
			});
		} catch (error) {
			if (this.queue === queue) this.queue = undefined;
			await queue.disconnect();
			throw error;
		}
	}

	/** Schedules a registered pending row without redelivering completed work.
	 * @param row - Current registration state.
	 * @returns A promise for publication or a terminal-state skip.
	 */
	async publishRegistered(row: RegisteredQuality | null): Promise<void> {
		if (row?.nextAttemptAt && (row.state === "PENDING" || row.state === "RETRY_WAIT")) {
			await this.publish(row, Math.max(0, row.nextAttemptAt.getTime() - Date.now()));
		}
	}

	/** Releases the producer connection if it was started.
	 * @returns A promise for cleanup.
	 */
	async close(): Promise<void> {
		await this.queue?.close();
	}
}

export const qualityQueue = new QualityQueue();
