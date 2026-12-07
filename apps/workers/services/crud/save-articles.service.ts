/** Persists standardized articles and hands new records to optional AI processing. */
import { prisma } from "@techblog/database/src/client.js";
import type { CandidateArticleDTO, CreateRawArticleDto } from "@techblog/shared";
import { ContentService } from "../../utils/helpers/clean-text.helper.js";
import { QueueProducer } from "../../queues/producer.queue.js";

type RawArticle = Awaited<ReturnType<typeof prisma.rawArticle.create>>;
type SaveCounts = { stored: number; duplicate: number; failed: number };

export class RawArticleService {
	/** Saves standardized articles and counts each persistence outcome.
	 * @param articles - Articles in feed order.
	 * @param aiEnabled - Whether to queue extraction for newly stored articles.
	 * @returns Counts of stored, repeated, and failed articles.
	 */
	async bulkSave(articles: CreateRawArticleDto[], aiEnabled: boolean): Promise<SaveCounts> {
		const counts: SaveCounts = { stored: 0, duplicate: 0, failed: 0 };
		for (const article of articles) {
			let stored: RawArticle | null;
			try {
				stored = await this.saveRawArticle(article);
			} catch (error) {
				if (this.isIdentityConflict(error)) {
					counts.duplicate++;
					continue;
				}
				counts.failed++;
				console.error(`Raw article storage failed for source ${article.sourceId}.`);
				continue;
			}
			if (!stored) {
				counts.duplicate++;
				continue;
			}
			counts.stored++;
			if (aiEnabled) {
				try {
					await this.queueExtraction(stored);
				} catch {
					console.error(`Metadata queue handoff failed for article ${stored.id}.`);
				}
			}
		}
		return counts;
	}

	/** Inserts an article once within its publisher source.
	 * @param article - Normalized article with an effective identity.
	 * @returns The stored article or null when it is already represented.
	 */
	async saveRawArticle(article: CreateRawArticleDto): Promise<RawArticle | null> {
		const data = this.mapToPrismaData(article);
		return prisma.$transaction(async (tx): Promise<RawArticle | null> => {
			// Serialize identity checks within the source, including GUID and URL transitions.
			await tx.$queryRaw`SELECT id FROM "Source" WHERE id = ${data.sourceId} FOR UPDATE`;
			const existing = await tx.rawArticle.findFirst({
				where: {
					sourceId: data.sourceId,
					OR: [
						{ ingestionIdentity: data.ingestionIdentity },
						data.guid ? { ingestionIdentity: `url:${data.link}` } : { link: data.link },
					],
				},
				select: { id: true },
			});
			return existing ? null : tx.rawArticle.create({ data });
		});
	}

	/** Identifies a uniqueness failure at the specific source identity constraint.
	 * @param error - Error from article persistence.
	 * @returns Whether the database reported an exact article identity conflict.
	 */
	private isIdentityConflict(error: unknown): boolean {
		if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2002") return false;
		const target = "meta" in error ? JSON.stringify(error.meta) : undefined;
		return target?.includes("RawArticle_sourceId_ingestionIdentity_key") === true ||
			target?.includes('["sourceId","ingestionIdentity"]') === true;
	}

	/** Enqueues the existing metadata extraction job after raw storage succeeds.
	 * @param article - Newly stored article.
	 * @returns A promise for queue handoff and candidate status update.
	 */
	private async queueExtraction(article: RawArticle): Promise<void> {
		const candidate = await this.saveCandidateArticle(this.mapToCandidateData(article));
		const producer = new QueueProducer("extracting");
		try {
			await producer.add("meta_extracting", {
				rawArticleId: candidate.id,
				content: article.content || "",
			}, `extract-${candidate.id}`);
			await prisma.articleCandidate.update({
				where: { id: candidate.id },
				data: { status: "QUEUED" },
			});
		} finally {
			await producer.close();
		}
	}

	/** Creates or refreshes an extraction candidate.
	 * @param article - Candidate data derived from a stored raw article.
	 * @returns The stored candidate.
	 */
	async saveCandidateArticle(article: CandidateArticleDTO): Promise<Awaited<ReturnType<typeof prisma.articleCandidate.create>>> {
		if (!article.rawArticleId) throw new Error("Raw article ID is required for a candidate.");
		if (!article.cleanedTitle) throw new Error("Cleaned title is required for a candidate.");
		if (!article.embeddingText) throw new Error("Embedding text is required for a candidate.");
		const data = {
			cleanedTitle: article.cleanedTitle,
			embeddingText: article.embeddingText,
			status: "FAILED" as const,
		};
		return prisma.articleCandidate.upsert({
			where: { rawArticleId: article.rawArticleId },
			update: data,
			create: { rawArticleId: article.rawArticleId, ...data },
		});
	}

	/** Maps standardized fields to Prisma's raw article shape.
	 * @param article - Article supplied by the fetcher.
	 * @returns Data for a new raw article.
	 */
	private mapToPrismaData(article: CreateRawArticleDto): Omit<RawArticle, "id" | "hash" | "createdAt" | "updatedAt"> {
		return {
			sourceId: article.sourceId,
			title: article.title,
			link: article.link,
			guid: article.guid ?? null,
			ingestionIdentity: article.ingestionIdentity,
			content: article.content ?? null,
			summary: article.summary ?? null,
			rawHtml: null,
			author: article.author ?? null,
			imageUrl: article.imageUrl,
			publishedAt: article.publishedAt ?? null,
			fetchedAt: article.fetchedAt,
		};
	}

	/** Builds the metadata candidate input used by the current queue flow.
	 * @param article - ID, title and body of the stored article.
	 * @returns Candidate fields for metadata extraction.
	 */
	private mapToCandidateData(article: RawArticle): CandidateArticleDTO {
		const contentService = new ContentService();
		const cleanedTitle = contentService.clean(article.title);
		const cleanedContent = contentService.clean(article.content || "");
		return {
			rawArticleId: article.id,
			cleanedTitle,
			embeddingText: [cleanedTitle, cleanedContent.slice(0, 800)].filter(Boolean).join("\n"),
		};
	}
}
