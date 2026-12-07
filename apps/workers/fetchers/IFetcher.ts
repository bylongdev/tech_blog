/** Describes fetched articles and entries rejected during normalization. */
import type { CreateRawArticleDto } from "@techblog/shared";

export interface FetchResult {
	itemsFound: number;
	articles: CreateRawArticleDto[];
	rejected: { position: number; reason: string }[];
}

export interface IFetcher {
	/** Fetches and normalizes the source. @returns The articles and rejected entries. */
	fetch(): Promise<FetchResult>;
}
