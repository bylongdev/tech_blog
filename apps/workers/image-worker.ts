/** Starts the independently operated article image worker and dispatcher. */
import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "@techblog/database/src/client.js";
import { IMAGE_LIMITS, readImageWorkerConfig } from "./config/image-worker.config.js";
import { discoverArticleImages } from "./jobs/discover-article-images.job.js";
import { ArticleImagesQueue } from "./queues/article-images.queue.js";
import { ArticleImagesWorker } from "./queues/workers/article-images.worker.js";
import { ArticleImageService } from "./services/images/article-image.service.js";
import { ImageStorageService } from "./services/images/image-storage.service.js";

/** Runs discovery and image processing until the process receives a stop signal.
 * @returns A promise for worker shutdown and connection cleanup.
 */
async function main(): Promise<void> {
	const config = readImageWorkerConfig(process.env);
	const storage = new ImageStorageService(config.storageDir);
	await storage.setup();

	const images = new ArticleImageService();
	const queue = new ArticleImagesQueue();
	const worker = new ArticleImagesWorker(images, storage);
	const controller = new AbortController();
	const { signal } = controller;
	/** Requests a graceful image-worker shutdown. @returns No value. */
	const stop = (): void => controller.abort();
	process.once("SIGINT", stop);
	process.once("SIGTERM", stop);
	let consumer: ReturnType<ArticleImagesWorker["start"]> | undefined;
	try {
		consumer = worker.start();
		console.log("Article image worker started.");
		while (!signal.aborted) {
			try {
				await discoverArticleImages(config.autoFrom, images, worker, queue);
			} catch {
				console.error("Article image discovery or delivery failed. Persisted work will be rediscovered.");
			}
			try {
				await delay(IMAGE_LIMITS.pollIntervalMs, undefined, { signal });
			} catch (error) {
				if (!signal.aborted) throw error;
			}
		}
	} finally {
		process.removeListener("SIGINT", stop);
		process.removeListener("SIGTERM", stop);
		await Promise.allSettled([consumer?.close(), queue.close()]);
	}
}

try {
	await main();
} catch (error) {
	console.error(error instanceof Error && error.message.startsWith("ARTICLE_IMAGES_")
		? error.message
		: "Article image worker could not run. Check its configuration, storage, and dependencies.");
	process.exitCode = 1;
} finally {
	await prisma.$disconnect();
}
