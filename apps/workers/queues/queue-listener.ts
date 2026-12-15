/** Runs schema recovery alongside optional extraction and embedding consumers. */
import { pathToFileURL } from "node:url";
import { redisConfig } from "./connection.js";
import { qualityAiEnabled, requireQualityAi } from "../config/quality-worker.config.js";

class QueueListener {
	private started = false;

	/** Starts local recovery once and loads AI workers only in enabled mode.
	 * @returns Completion of startup.
	 */
	async start(): Promise<void> {
		if (this.started) return;
		const aiEnabled = qualityAiEnabled();
		if (aiEnabled) {
			requireQualityAi();
			if (!redisConfig.host.trim() || !Number.isInteger(redisConfig.port) || redisConfig.port < 1 || redisConfig.port > 65535) {
				throw new Error("A valid Redis host and port are required for AI workers.");
			}
		}
		this.started = true;
		const { prisma } = await import("@techblog/database/src/client.js");
		const consumers: Array<{ close(): Promise<void> }> = [];
		try {
			const { schemaJob } = await import("../jobs/check-summary-schema.job.js");
			consumers.push(schemaJob);
			await schemaJob.start();
			if (aiEnabled) {
				consumers.push((await import("./workers/embedding.worker.js")).embeddingWorker);
				consumers.push((await import("./workers/extracting.worker.js")).extractingWorker);
			}
		} catch (error) {
			await Promise.allSettled(consumers.map(worker => worker.close()));
			await prisma.$disconnect();
			this.started = false;
			throw error;
		}

		/** Closes all consumers before disconnecting their shared database.
		 * @returns Completion of listener shutdown.
		 */
		const stop = async (): Promise<void> => {
			process.removeListener("SIGINT", stop);
			process.removeListener("SIGTERM", stop);
			const closed = await Promise.allSettled(consumers.map(worker => worker.close()));
			const [database] = await Promise.allSettled([prisma.$disconnect()]);
			if (database.status === "rejected") closed.push(database);
			process.exit(closed.some(result => result.status === "rejected") ? 1 : 0);
		};
		process.once("SIGINT", stop);
		process.once("SIGTERM", stop);
		console.log(aiEnabled ? "Schema recovery and AI workers started." : "Schema recovery started.");
	}
}

export const queueListener = new QueueListener();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		await queueListener.start();
	} catch {
		console.error("Worker startup failed. Check database configuration and any enabled AI workers.");
		process.exitCode = 1;
	}
}
