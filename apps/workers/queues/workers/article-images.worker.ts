/** Processes leased image jobs and recovers interrupted file publication. */
import { Worker } from "bullmq";
import { ImageDownloadError, ImageHttpClient } from "../../clients/image-http.client.js";
import { IMAGE_LIMITS } from "../../config/image-worker.config.js";
import type { ArticleImage, ArticleImageService, ImageDelivery, RecoveryResult } from "../../services/images/article-image.service.js";
import { ImageStorageService, type StoredImageMetadata } from "../../services/images/image-storage.service.js";
import { InvalidImageError, validateImage } from "../../services/images/image-validation.service.js";
import { ARTICLE_IMAGES_QUEUE } from "../article-images.queue.js";
import { redisConfig } from "../connection.js";

export class ArticleImagesWorker {
	/** Initializes the image consumer's persistence, storage, and transport dependencies.
	 * @param images - Durable image state service.
	 * @param storage - Private image volume.
	 * @param client - Validating HTTP client used for image requests.
	 */
	constructor(
		private readonly images: ArticleImageService,
		private readonly storage: ImageStorageService,
		private readonly client: ImageHttpClient = new ImageHttpClient(),
	) {}

	/** Starts the image-only BullMQ consumer.
	 * @returns The running consumer, owned by the image worker process.
	 */
	start(): Worker<ImageDelivery, void, "download"> {
		const worker = new Worker<ImageDelivery, void, "download">(
			ARTICLE_IMAGES_QUEUE,
			(job) => this.process(job.data),
			{ connection: redisConfig, concurrency: IMAGE_LIMITS.concurrency },
		);
		worker.on("error", () => console.error("Article image consumer error."));
		worker.on("failed", () => console.error("Article image delivery failed. Persisted state will be reconciled."));
		return worker;
	}

	/** Downloads and stores an image for the current claim only.
	 * @param work - Image row and its expected attempt generation.
	 * @returns A promise for the attempt and local staging cleanup.
	 */
	async process(work: ImageDelivery): Promise<void> {
		const image = await this.images.claim(work);
		const token = image?.claimToken;
		if (!image || !token) return;

		try {
			let file: StoredImageMetadata;
			try {
				const bytes = await this.client.download(image.originalUrl);
				const metadata = await validateImage(bytes);
				await this.storage.stage(image, token, bytes);
				file = { ...metadata, storageKey: this.storage.storageKey(image) };
			} catch (error) {
				const known = error instanceof ImageDownloadError || error instanceof InvalidImageError;
				const code = known ? error.code : "storage_write_failure";
				const retryable = error instanceof ImageDownloadError ? error.retryable : !(error instanceof InvalidImageError);
				const status = await this.images.fail(image, code, retryable);
				if (status) console.warn(`Article image ${image.id}: ${status} (${code}).`);
				return;
			}
			// Recovery adopts the canonical file if the database update fails after publication.
			const stored = await this.images.finish(image, file, () => this.storage.publish(image, token));
			if (stored) console.log(`Article image ${image.id}: STORED.`);
		} finally {
			await this.discardStage(image, token);
		}
	}

	/** Recovers an expired claim before spending another download attempt.
	 * @param id - ID discovered with an expired processing lease.
	 * @returns A promise for the resulting outcome and diagnostics.
	 */
	async recover(id: string): Promise<void> {
		const status = await this.images.recover(id, async (image): Promise<RecoveryResult> => {
			try {
				const file = await this.storage.inspect(image);
				return file ? { state: "stored", file } : { state: "missing" };
			} catch (error) {
				if (error instanceof InvalidImageError) return { state: "invalid" };
				throw error;
			} finally {
				if (image.claimToken) await this.discardStage(image, image.claimToken);
			}
		});
		if (status) console.log(`Article image ${id}: recovered as ${status}.`);
	}

	/** Removes temporary bytes while keeping filesystem details out of diagnostics.
	 * @param image - Image whose attempt created the file.
	 * @param token - Claim associated with the staging file.
	 * @returns A promise for best-effort cleanup.
	 */
	private async discardStage(image: ArticleImage, token: string): Promise<void> {
		try {
			await this.storage.removeStage(image, token);
		} catch {
			console.error(`Could not remove staging file for article image ${image.id}.`);
		}
	}
}
