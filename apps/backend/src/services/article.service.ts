/** Coordinates management and public article operations. */
import type { ArticleVerificationDto } from "@techblog/shared";
import {
	listVerifiedArticles, listManagementArticles, getManagementArticle,
	type ManagementRow, type ManagementDetail,
} from "@techblog/database/src/services/article-visibility.service.js";
import { prisma } from "@techblog/database/src/client.js";

type Managed<T> = Omit<T, "approvedAt"> & ArticleVerificationDto;

/** Expose only the verification label state.
 * @param row - Management projection containing the approval timestamp.
 * @returns Existing article fields and the public-facing boolean for administrators.
 */
function toManagementDto<T extends { approvedAt: Date | null }>(row: T): Managed<T> {
	const { approvedAt, ...article } = row;
	return { ...article, isVerified: approvedAt !== null };
}

/** Handles authorized management operations. */
export class ArticleService {
	/** Read candidates in every processing state.
	 * @returns All candidate summaries for administrators.
	 */
	async listArticles(): Promise<Managed<ManagementRow>[]> {
		return (await listManagementArticles()).map(toManagementDto);
	}

	/** Read one candidate by ID.
	 * @param id - Candidate ID.
	 * @returns Management details or null when absent.
	 */
	async getArticleById(id: string): Promise<Managed<ManagementDetail> | null> {
		const article = await getManagementArticle(id);
		return article ? toManagementDto(article) : null;
	}

	async countArticlesByMonth() {
		return await prisma.$queryRaw<
			{ month: string; raw: number; processed: number }[]
		>`
			SELECT
				DATE_TRUNC('month', "publishedAt") AS month,
				COUNT(DISTINCT ra.id)::int AS raw,
				COUNT(DISTINCT ac.id)::int AS processed
			FROM "RawArticle" as ra, "ArticleCandidate" as ac
			GROUP BY month
			ORDER BY month ASC;
		`;
	}

	async deleteArticleById(id: string) {
		return await prisma.articleCandidate.delete({
			where: { id },
		});
	}
}

/** Provides the public article collection for every role. */
export class ArticleServiceV2 {
	/** Fetch an approved page.
	 * @param skip - Validated reader offset.
	 * @returns Public article projections.
	 */
	async listArticles(skip: number): ReturnType<typeof listVerifiedArticles> {
		return listVerifiedArticles(skip);
	}
}
