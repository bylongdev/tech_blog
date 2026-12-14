/** Separates approved public reads from management projections. */
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../client.js";

const PUBLIC_FIELDS = {
	id: true,
	cleanedTitle: true,
	category: true,
	subCategory: true,
	class: true,
	entities: true,
	products: true,
	event: true,
	summary: true,
	createdAt: true,
	status: true,
	rawArticle: {
		select: {
			content: true,
			author: true,
			link: true,
			imageUrl: true,
			publishedAt: true,
			source: {
				select: {
					name: true,
				},
			},
		},
	},
} as const;

type PublicArticle = Prisma.ArticleCandidateGetPayload<{ select: typeof PUBLIC_FIELDS }>;

/** Restricts pagination to explicitly approved versions.
 * @param skip - Validated offset in the approved collection.
 * @returns Up to ten public articles in stable order.
 */
export async function listVerifiedArticles(skip: number): Promise<PublicArticle[]> {
	return prisma.articleCandidate.findMany({
		where: { approvedAt: { not: null } },
		orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		select: PUBLIC_FIELDS,
		skip,
		take: 10,
	});
}

const MANAGEMENT_LIST = {
	id: true,
	approvedAt: true,
	category: true,
	subCategory: true,
	class: true,
	entities: true,
	products: true,
	event: true,
	summary: true,
	createdAt: true,
	status: true,
	rawArticle: {
		select: {
			id: true,
			link: true,
			author: true,
			createdAt: true,
		},
	},
} as const;
const MANAGEMENT_DETAIL = {
	id: true,
	approvedAt: true,
	rawArticleId: true,
	category: true,
	subCategory: true,
	class: true,
	entities: true,
	products: true,
	event: true,
	summary: true,
	cleanedTitle: true,
	groupId: true,
	status: true,
	createdAt: true,
	updatedAt: true,
	rawArticle: {
		select: {
			id: true,
			title: true,
			link: true,
			summary: true,
			content: true,
			author: true,
			publishedAt: true,
			fetchedAt: true,
			source: {
				select: {
					name: true,
				},
			},
		},
	},
} as const;

export type ManagementRow = Prisma.ArticleCandidateGetPayload<{ select: typeof MANAGEMENT_LIST }>;
export type ManagementDetail = Prisma.ArticleCandidateGetPayload<{ select: typeof MANAGEMENT_DETAIL }>;

/** Read all candidates for authorized inspection.
 * @returns Candidate rows including their internal approval timestamps.
 */
export async function listManagementArticles(): Promise<ManagementRow[]> {
	return prisma.articleCandidate.findMany({
		orderBy: { createdAt: "desc" },
		select: MANAGEMENT_LIST,
	});
}

/** Look up a candidate independently of processing status.
 * @param id - Candidate identifier.
 * @returns The management projection or null for an unknown candidate.
 */
export async function getManagementArticle(id: string): Promise<ManagementDetail | null> {
	return prisma.articleCandidate.findUnique({ where: { id }, select: MANAGEMENT_DETAIL });
}
