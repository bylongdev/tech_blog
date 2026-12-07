/** Reconciles persisted articles and dispatches due image work. */
import type { ArticleImagesQueue } from "../queues/article-images.queue.js";
import type { ArticleImageService } from "../services/images/article-image.service.js";
import type { ArticleImagesWorker } from "../queues/workers/article-images.worker.js";

/** Runs a bounded discovery, recovery, and delivery cycle.
 * @param autoFrom - Fixed automatic eligibility cutoff.
 * @param images - Durable image registration and lookup service.
 * @param worker - Expired claim recovery service.
 * @param queue - Image delivery producer.
 * @returns A promise that resolves after this cycle's due work is dispatched.
 */
export async function discoverArticleImages(
	autoFrom: Date,
	images: ArticleImageService,
	worker: ArticleImagesWorker,
	queue: ArticleImagesQueue,
): Promise<void> {
	for (const id of await images.expired()) {
		try {
			await worker.recover(id);
		} catch {
			console.error(`Could not recover article image ${id}.`);
		}
	}
	await images.discover(autoFrom);
	await queue.enqueue(await images.due());
}
