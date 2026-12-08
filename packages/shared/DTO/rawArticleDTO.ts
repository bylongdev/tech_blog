/** Defines the standardized article supplied to ingestion persistence. */
import type { ArticleBodySource } from "./article-body.dto.js";

export interface CreateRawArticleDto {
	title: string;
	link: string;
	guid?: string;
	ingestionIdentity: string;
	content: string;
	bodySource: ArticleBodySource;
	summary?: string;
	rawHtml?: string;
	author?: string;
	imageUrl: string[];
	publishedAt?: Date;
	sourceId: string;
	fetchedAt: Date;
	/** Transient feed position for rejection diagnostics; never persisted. */
	feedPosition?: number;
}
