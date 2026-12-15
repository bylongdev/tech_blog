/** Consumes quality work and reconciles missed registration, publication and lease expiry. */
import { Worker, type Job } from "bullmq";
import { QualityAssessmentService } from "@techblog/database/src/services/quality-assessment.service.js";
import { AssessQualityJob, prepareQuality } from "../../jobs/assess-quality.job.js";
import { QUALITY_JOB, QUALITY_QUEUE, qualityQueue, type QualityQueue } from "../quality.queue.js";
import { redisConfig } from "../connection.js";
import { requireQualityAssessment, requireQualityAi } from "../../config/quality-worker.config.js";

const SWEEP_INTERVAL_MS = 60_000;

/** Parses only a valid ID-only assessment delivery.
 * @param job - Untrusted BullMQ envelope.
 * @returns An assessment ID, or null for an invalid message.
 */
export function qualityDeliveryId(job: Pick<Job, "name" | "data">): string | null {
	const data: unknown = job.data;
	if (job.name !== QUALITY_JOB || !data || typeof data !== "object"
		|| Object.keys(data).length !== 1 || !("assessmentId" in data)) return null;
	return typeof data.assessmentId === "string" && /^[\w-]{1,128}$/.test(data.assessmentId) ? data.assessmentId : null;
}

export class QualityWorker {
	private cursor: string | null = null;
	private consumer: Worker | undefined;
	private timer: NodeJS.Timeout | undefined;
	private sweep: Promise<void> | undefined;

	/** Wires quality recovery to the existing database and queue clients.
	 * @param store - Durable assessment and outbox operations.
	 * @param queue - ID-only producer.
	 */
	constructor(private readonly store = new QualityAssessmentService(), private readonly queue: Pick<QualityQueue, "publish" | "close"> = qualityQueue) {}

	/** Starts the quality consumer and independently schedules recovery.
	 * @returns No value.
	 */
	start(): void {
		requireQualityAssessment();
		if (this.consumer) return;
		requireQualityAi();
		const handler = new AssessQualityJob(this.store, undefined, this.queue);
		this.consumer = new Worker(QUALITY_QUEUE, async job => {
			const id = qualityDeliveryId(job);
			if (!id) {
				console.warn("Quality delivery rejected reason=INVALID_ENVELOPE");
				return;
			}
			await handler.run(id);
		}, { connection: redisConfig, concurrency: 1 });
		this.consumer.on("error", () => console.error("Quality consumer connection failed."));
		this.timer = setInterval(() => this.scheduleSweep(), SWEEP_INTERVAL_MS);
		this.scheduleSweep();
	}

	/** Starts a recovery pass if the previous one has finished.
	 * @returns No value.
	 */
	private scheduleSweep(): void {
		if (this.sweep) return;
		this.sweep = this.recover().finally(() => { this.sweep = undefined; });
	}

	/** Runs independent bounded database recovery tasks.
	 * @returns Completion of the current sweep.
	 */
	async recover(): Promise<void> {
		if (this.queue === qualityQueue) requireQualityAssessment();
		const results = await Promise.allSettled([this.store.expire(), this.publishDue(), this.registerFlagged()]);
		for (const [index, result] of results.entries()) {
			if (result.status === "rejected") {
				console.error(`Quality recovery stage=${["expiry", "dispatch", "registration"][index]} reason=OPERATION_FAILED`);
			}
		}
	}

	/** Publishes persisted due assessment IDs and delays failed publications.
	 * @returns Completion of the due batch.
	 */
	private async publishDue(): Promise<void> {
		for (const delivery of await this.store.due()) {
			try {
				await this.queue.publish(delivery);
			} catch {
				console.warn(`Quality assessment=${delivery.id} stage=dispatch reason=QUEUE_UNAVAILABLE`);
				try { await this.store.backOff(delivery); }
				catch { console.warn(`Quality assessment=${delivery.id} stage=backoff reason=STORAGE_UNAVAILABLE`); }
			}
		}
	}

	/** Recovers pending generation flags using a rotating bounded cursor.
	 * @returns Completion of the flag batch.
	 */
	private async registerFlagged(): Promise<void> {
		const ids = await this.store.flagged(this.cursor);
		for (const id of ids) {
			this.cursor = id;
			try {
				await this.store.register(id, "AUTO", prepareQuality);
			} catch {
				console.warn(`Quality candidate=${id} stage=registration reason=STORAGE_UNAVAILABLE`);
			}
		}
		if (!ids.length) this.cursor = null;
	}

	/** Stops work and waits for active deliveries and recovery before releasing Redis.
	 * @returns Completion of quality shutdown.
	 */
	async close(): Promise<void> {
		clearInterval(this.timer);
		await Promise.allSettled([this.consumer?.close(), this.sweep]);
		await this.queue.close();
	}
}
