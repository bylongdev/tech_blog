/** Defines the standardized article supplied to ingestion persistence. */
export interface CreateRawArticleDto {
	title: string;
	link: string;
	guid?: string;
	ingestionIdentity: string;
	content?: string;
	summary?: string;
	rawHtml?: string;
	author?: string;
	imageUrl: string[];
	publishedAt?: Date;
	sourceId: string;
	fetchedAt: Date;
}
