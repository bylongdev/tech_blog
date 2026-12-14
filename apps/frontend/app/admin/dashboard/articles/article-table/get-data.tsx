/** Loads candidate summaries with the current administrator session. */
"use server";

import { cookies } from "next/headers";
import type { ArticleVerificationDto } from "@techblog/shared";
import type { Article } from "./columns";

interface ArticleCandidateResponse {
	articles: Array<ArticleVerificationDto & {
		id: string;
		rawArticle: {
			id: string;
		};
		category?: string;
		subCategory?: string;
		class?: string;
		status: string;
		createdAt: string;
	}>;
}

/** Fetch fresh records and propagate failed requests to the table.
 * @returns Rows with separate processing and verification states.
 */
export async function getData(): Promise<Article[]> {
	const cookieStore = await cookies();

	const res = await fetch(`${process.env.SERVER_API_URL}/api/v1/articles`, {
		method: "GET",
		cache: "no-store",
		headers: {
			"Content-Type": "application/json",
			Cookie: cookieStore.toString(),
		},
	});

	const data: ArticleCandidateResponse & { message?: string } =
		await res.json();

	if (!res.ok) {
		throw new Error(data?.message ?? "Failed to fetch articles");
	}

	if (data.articles.some((row) => typeof row.isVerified !== "boolean")) {
		throw new Error("Missing article verification state.");
	}

	const articles: Article[] = data.articles.map((article) => ({
		id: article.id,
		rawArticleId: article.rawArticle.id,
		category: article.category ?? "-",
		subCategory: article.subCategory ?? "-",
		class: article.class ?? "-",
		status: article.status,
		isVerified: article.isVerified,
		createdAt: new Date(article.createdAt).toLocaleDateString("en-AU", {
			year: "numeric",
			month: "short",
			day: "numeric",
		}),
	}));
	return articles;
}
