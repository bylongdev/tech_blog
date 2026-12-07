/** Delivers durable image attempt identifiers via the isolated BullMQ queue. */
import { Queue } from "bullmq";
import type { ImageDelivery } from "../services/images/article-image.service.js";
import { redisConfig } from "./connection.js";

export const ARTICLE_IMAGES_QUEUE = "article-images";

export class ArticleImagesQueue {
	private readonly queue = new Queue<ImageDelivery, void, "download">(ARTICLE_IMAGES_QUEUE, {
		connection: {
			...redisConfig,
			maxRetriesPerRequest: 1,
			enableOfflineQueue: false,
			connectTimeout: 3_000,
			commandTimeout: 3_000,
		},
		defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
	});

	/** Installs a safe connection error handler for the image producer. */
	constructor() {
		this.queue.on("error", () => console.error("Image queue producer connection failed."));
	}

	/** Delivers one queue message per image and generation.
	 * @param images - Due generation identifiers from PostgreSQL.
	 * @returns A promise for delivery of the batch.
	 */
	async enqueue(images: ImageDelivery[]): Promise<void> {
		if (images.length === 0) return;
		await this.queue.addBulk(images.map((data) => ({
			name: "download",
			data,
			opts: { jobId: `image-${data.imageId}-${data.generation}` },
		})));
	}

	/** Releases the producer Redis connection.
	 * @returns A promise for queue cleanup.
	 */
	async close(): Promise<void> {
		await this.queue.close();
	}
}
