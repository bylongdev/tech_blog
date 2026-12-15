/** Starts and stops standalone or ingestion-hosted AI queue consumers. */
import { pathToFileURL } from "node:url";
import { redisConfig } from "./connection.js";
import { qualityAiEnabled, requireQualityAi } from "../config/quality-worker.config.js";

class QueueListener {
	private started = false;

	/** Starts AI listeners only after validating enabled configuration.
	 * @returns Completion of startup.
	 */
	async start(): Promise<void> {
		if (this.started || !qualityAiEnabled()) return;
		requireQualityAi();
		if (!redisConfig.host.trim() || !Number.isInteger(redisConfig.port) || redisConfig.port < 1 || redisConfig.port > 65535) {
			throw new Error("A valid Redis host and port are required for AI workers.");
		}
		const { prisma } = await import("@techblog/database/src/client.js");
		const [{ embeddingWorker }, { extractingWorker }, { QualityWorker }] = await Promise.all([
			import("./workers/embedding.worker.js"),
			import("./workers/extracting.worker.js"),
			import("./workers/quality.worker.js"),
		]);
		const quality = new QualityWorker();
		quality.start();
		this.started = true;

		/** Closes all consumers before disconnecting their shared database.
		 * @returns Completion of listener shutdown.
		 */
		const stop = async (): Promise<void> => {
			process.removeListener("SIGINT", stop);
			process.removeListener("SIGTERM", stop);
			const closed = await Promise.allSettled([quality.close(), embeddingWorker.close(), extractingWorker.close()]);
			const [database] = await Promise.allSettled([prisma.$disconnect()]);
			if (database.status === "rejected") closed.push(database);
			process.exit(closed.some(result => result.status === "rejected") ? 1 : 0);
		};
		process.once("SIGINT", stop);
		process.once("SIGTERM", stop);
		console.log("Queue workers started.");
	}
}

export const queueListener = new QueueListener();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		await queueListener.start();
	} catch {
		console.error("AI queue workers could not start. Check the database, Redis and AI configuration.");
		process.exitCode = 1;
	}
}
