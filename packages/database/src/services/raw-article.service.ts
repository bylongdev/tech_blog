/** Enforces the required-body gate and source-scoped identity before raw article insertion. */
import { validateArticleBody, type CreateRawArticleDto, type BodyRejectionReason } from "@techblog/shared";
import { prisma } from "../client.js";

type RawArticle = Awaited<ReturnType<typeof prisma.rawArticle.create>>;

export class ArticleBodyRejectedError extends Error {
	/** Carries a safe body rejection code without source text.
	 * @param reason - Stable shared policy rejection code.
	 */
	constructor(public readonly reason: BodyRejectionReason) {
		super(reason);
		this.name = "ArticleBodyRejectedError";
	}
}

export class RawArticlePersistenceService {
	/** Validates a new article and inserts it at most once within the source.
	 * @param article - Normalized fields with verified publisher body provenance.
	 * @returns The new row, or null for an existing source identity.
	 * @throws For rejected body, invalid required fields, or persistence failure.
	 */
	async save(article: CreateRawArticleDto): Promise<RawArticle | null> {
		const body = validateArticleBody(article.content, article.bodySource);
		if (!body.valid) throw new ArticleBodyRejectedError(body.reason);
		if (typeof article.title !== "string" || !article.title.trim() ||
			typeof article.sourceId !== "string" || !article.sourceId.trim() ||
			typeof article.ingestionIdentity !== "string" || !article.ingestionIdentity.trim()) {
			throw new Error("Article title, source ID, and ingestion identity are required.");
		}
		if (typeof article.link !== "string" || !/^https?:\/\/[^\s]+$/i.test(article.link)) {
			throw new Error("Original HTTP(S) article link is required.");
		}
		const url = new URL(article.link);
		if (url.username || url.password) throw new Error("Article link must not contain credentials.");
		const data = {
			sourceId: article.sourceId, title: article.title, link: article.link,
			guid: article.guid ?? null, ingestionIdentity: article.ingestionIdentity,
			content: body.body, bodySource: body.bodySource, summary: article.summary ?? null,
			rawHtml: null, author: article.author ?? null, imageUrl: article.imageUrl,
			publishedAt: article.publishedAt ?? null, fetchedAt: article.fetchedAt,
		};
		return prisma.$transaction(async (tx): Promise<RawArticle | null> => {
			// Serialize GUID/URL identity transitions within the publisher source.
			await tx.$queryRaw`SELECT id FROM "Source" WHERE id = ${data.sourceId} FOR UPDATE`;
			const existing = await tx.rawArticle.findFirst({
				where: { sourceId: data.sourceId, OR: [
					{ ingestionIdentity: data.ingestionIdentity },
					data.guid ? { ingestionIdentity: `url:${data.link}` } : { link: data.link },
				] }, select: { id: true },
			});
			return existing ? null : tx.rawArticle.create({ data });
		});
	}
}
