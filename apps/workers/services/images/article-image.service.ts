/** Owns image registration, durable attempt state, and lease-protected publication. */
import { randomUUID } from "node:crypto";
import { prisma } from "@techblog/database/src/client.js";
import { IMAGE_LIMITS } from "../../config/image-worker.config.js";
import type { StoredImageMetadata } from "./image-storage.service.js";

export type ArticleImage = NonNullable<Awaited<ReturnType<typeof prisma.articleImage.findFirst>>>;

interface ImageInput {
	rawArticleId: string;
	originalUrl: string;
}

interface ImageRequestResult {
	registered: number;
	existing: number;
	withoutImages: string[];
}

export interface ImageDelivery {
	imageId: string;
	generation: number;
}

export class ImageRequestError extends Error {}

export type RecoveryResult =
	| { state: "stored"; file: StoredImageMetadata }
	| { state: "missing" }
	| { state: "invalid" };

export class ArticleImageService {
	/** Registers a bounded batch of missing pairs from already-committed articles.
	 * @param autoFrom - Fixed first-enablement cutoff.
	 * @returns Count of new image rows created in this batch.
	 */
	async discover(autoFrom: Date): Promise<number> {
		const images = await prisma.$queryRaw<ImageInput[]>`
			SELECT article.id AS "rawArticleId", saved.url AS "originalUrl"
			FROM "RawArticle" AS article
			CROSS JOIN LATERAL (SELECT DISTINCT url FROM unnest(article."imageUrl") AS url WHERE url <> '') AS saved
			WHERE article."createdAt" >= ${autoFrom}
			  AND NOT EXISTS (
				SELECT 1 FROM "ArticleImage" AS image
				WHERE image."rawArticleId" = article.id AND image."originalUrl" = saved.url
			  )
			ORDER BY article."createdAt", article.id, saved.url
			LIMIT ${IMAGE_LIMITS.batchSize}
		`;
		if (images.length === 0) return 0;
		return (await prisma.articleImage.createMany({ data: images, skipDuplicates: true })).count;
	}

	/** Registers existing articles requested by the owner.
	 * @param ids - Explicit article IDs, validated before any registration.
	 * @returns New and existing image counts and IDs without image URLs.
	 */
	async request(ids: string[]): Promise<ImageRequestResult> {
		const selected = [...new Set(ids)];
		if (selected.length === 0 || selected.some((id) => !/^[\w-]+$/.test(id))) {
			throw new ImageRequestError("Provide one or more valid stored article IDs.");
		}
		return prisma.$transaction(async (tx): Promise<ImageRequestResult> => {
			const articles = await tx.rawArticle.findMany({
				where: { id: { in: selected } },
				select: { id: true, imageUrl: true },
			});
			const found = new Set(articles.map(({ id }) => id));
			const unknown = selected.filter((id) => !found.has(id));
			if (unknown.length) throw new ImageRequestError(`Unknown article IDs: ${unknown.join(", ")}`);

			const images: ImageInput[] = [];
			const withoutImages: string[] = [];
			for (const article of articles) {
				const urls = [...new Set(article.imageUrl.filter(Boolean))];
				if (urls.length === 0) withoutImages.push(article.id);
				for (const originalUrl of urls) images.push({ rawArticleId: article.id, originalUrl });
			}
			const registered = images.length
				? (await tx.articleImage.createMany({ data: images, skipDuplicates: true })).count
				: 0;
			return { registered, existing: images.length - registered, withoutImages };
		});
	}

	/** Lists a bounded batch of due download generations.
	 * @returns Pending work ready to be delivered to the image queue.
	 */
	async due(): Promise<ImageDelivery[]> {
		const rows = await prisma.articleImage.findMany({
			where: { status: "PENDING", nextAttemptAt: { lte: new Date() }, attemptCount: { lt: IMAGE_LIMITS.maxAttempts } },
			orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
			select: { id: true, attemptCount: true },
			take: IMAGE_LIMITS.batchSize,
		});
		return rows.map((row) => ({ imageId: row.id, generation: row.attemptCount + 1 }));
	}

	/** Claims exactly the delivered, currently due generation.
	 * @param delivery - Image identity and expected attempt generation.
	 * @returns The claimed row or null for early, repeated, or stale deliveries.
	 */
	async claim(delivery: ImageDelivery): Promise<ArticleImage | null> {
		if (!Number.isInteger(delivery.generation) || delivery.generation < 1 || delivery.generation > IMAGE_LIMITS.maxAttempts) return null;
		const now = new Date();
		const [image] = await prisma.articleImage.updateManyAndReturn({
			where: { id: delivery.imageId, status: "PENDING", attemptCount: delivery.generation - 1, nextAttemptAt: { lte: now } },
			data: {
				status: "PROCESSING",
				attemptCount: { increment: 1 },
				claimToken: randomUUID(),
				leaseExpiresAt: new Date(now.getTime() + IMAGE_LIMITS.leaseMs),
			},
		});
		return image ?? null;
	}

	/** Records an unsuccessful attempt if the supplied claim still owns the work.
	 * @param image - The previously claimed row.
	 * @param code - Safe failure diagnostic.
	 * @param retryable - Whether the bounded retry policy applies.
	 * @returns The written outcome, or null if the claim expired or changed.
	 */
	async fail(image: ArticleImage, code: string, retryable: boolean): Promise<"PENDING" | "FAILED" | "REJECTED" | null> {
		const now = new Date();
		const status = !retryable ? "REJECTED" : image.attemptCount >= IMAGE_LIMITS.maxAttempts ? "FAILED" : "PENDING";
		const result = await prisma.articleImage.updateMany({
			where: { id: image.id, status: "PROCESSING", claimToken: image.claimToken, leaseExpiresAt: { gt: now } },
			data: {
				status,
				lastErrorCode: code,
				claimToken: null,
				leaseExpiresAt: null,
				...(status === "PENDING" ? { nextAttemptAt: new Date(now.getTime() + IMAGE_LIMITS.retryDelayMs) } : {}),
			},
		});
		return result.count === 1 ? status : null;
	}

	/** Publishes and records a successful file only under the live database claim.
	 * @param image - The claimed image row.
	 * @param file - Validated file metadata for the canonical path.
	 * @param publish - Same-volume no-overwrite file publication.
	 * @returns Whether the row made the transition to stored.
	 */
	async finish(image: ArticleImage, file: StoredImageMetadata, publish: () => Promise<void>): Promise<boolean> {
		return prisma.$transaction(async (tx): Promise<boolean> => {
			await tx.$queryRaw`SELECT id FROM "ArticleImage" WHERE id = ${image.id} FOR UPDATE`;
			const current = await tx.articleImage.findUnique({ where: { id: image.id } });
			if (current?.status !== "PROCESSING" || current.claimToken !== image.claimToken || !current.leaseExpiresAt || current.leaseExpiresAt <= new Date()) return false;
			await publish();
			await tx.articleImage.update({ where: { id: image.id }, data: this.storedData(file) });
			return true;
		});
	}

	/** Lists a bounded batch of abandoned claims.
	 * @returns Image IDs with expired processing leases.
	 */
	async expired(): Promise<string[]> {
		const images = await prisma.articleImage.findMany({
			where: { status: "PROCESSING", leaseExpiresAt: { lte: new Date() } },
			orderBy: [{ leaseExpiresAt: "asc" }, { id: "asc" }],
			select: { id: true },
			take: IMAGE_LIMITS.batchSize,
		});
		return images.map((image) => image.id);
	}

	/** Reconciles a dead worker's file before scheduling another download.
	 * @param id - Candidate image row with an expired claim.
	 * @param inspect - Inspects the canonical file and discards abandoned staging bytes.
	 * @returns The recovered outcome, or null if another process handled the row.
	 */
	async recover(id: string, inspect: (image: ArticleImage) => Promise<RecoveryResult>): Promise<string | null> {
		return prisma.$transaction(async (tx): Promise<string | null> => {
			await tx.$queryRaw`SELECT id FROM "ArticleImage" WHERE id = ${id} FOR UPDATE`;
			const image = await tx.articleImage.findUnique({ where: { id } });
			if (image?.status !== "PROCESSING" || !image.leaseExpiresAt || image.leaseExpiresAt > new Date()) return null;

			const result = await inspect(image);
			if (result.state === "stored") {
				await tx.articleImage.update({ where: { id }, data: this.storedData(result.file) });
				return "STORED";
			}
			const status = result.state === "invalid" ? "REJECTED" : image.attemptCount >= IMAGE_LIMITS.maxAttempts ? "FAILED" : "PENDING";
			await tx.articleImage.update({ where: { id }, data: {
				status,
				lastErrorCode: result.state === "invalid" ? "invalid_canonical_file" : "interrupted_download",
				claimToken: null,
				leaseExpiresAt: null,
				...(status === "PENDING" ? { nextAttemptAt: new Date(Date.now() + IMAGE_LIMITS.retryDelayMs) } : {}),
			} });
			return status;
		}, { timeout: IMAGE_LIMITS.networkDeadlineMs });
	}

	/** Creates the atomic stored state for an already published file.
	 * @param file - Validated file metadata.
	 * @returns Database fields to persist on successful publication.
	 */
	private storedData(file: StoredImageMetadata): StoredImageMetadata & {
		status: "STORED"; storedAt: Date; claimToken: null; leaseExpiresAt: null; lastErrorCode: null;
	} {
		return { ...file, status: "STORED", storedAt: new Date(), claimToken: null, leaseExpiresAt: null, lastErrorCode: null };
	}
}
