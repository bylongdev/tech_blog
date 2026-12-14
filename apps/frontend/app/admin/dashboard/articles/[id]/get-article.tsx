/** Loads a single management record for the current session. */
import type { ArticleVerificationDto } from "@techblog/shared";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

export interface ArticleDetail extends ArticleVerificationDto {
  id: string;
  rawArticleId: string;
  cleanedTitle: string;
  category: string | null;
  subCategory: string | null;
  class: string | null;
  entities: string[];
  products: string[];
  event: string | null;
  summary: string | null;
  groupId: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  rawArticle: {
    id: string;
    title: string;
    link: string;
    summary: string | null;
    content: string | null;
    author: string | null;
    publishedAt: string | null;
    fetchedAt: string;
    source: {
      name: string;
    };
  };
}

interface ArticleDetailResponse {
  article: ArticleDetail;
  message?: string;
}

/** Fetch current details or show the missing candidate page.
 * @param id - Candidate identifier.
 * @returns The selected management record.
 */
export async function getArticle(id: string): Promise<ArticleDetail> {
  const cookieStore = await cookies();
  const response = await fetch(
    `${process.env.SERVER_API_URL}/api/v1/articles/${encodeURIComponent(id)}`,
    {
      headers: {
        Cookie: cookieStore.toString(),
      },
      cache: "no-store",
    },
  );

  if (response.status === 404) {
    notFound();
  }

  const data = (await response.json()) as ArticleDetailResponse;

  if (!response.ok) {
    throw new Error(data.message ?? "Failed to fetch article.");
  }

  if (typeof data.article.isVerified !== "boolean") {
    throw new Error("Missing article verification state.");
  }
  return data.article;
}
