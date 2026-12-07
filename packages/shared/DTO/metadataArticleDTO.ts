export interface MetadataArticleDTO {
	category?: string;
	subCategory?: string;
	class?: string;
	entities?: string[];
	products?: string[];
	event?: string;
	summary?: string;
	tldr: {
		headline: string;
		context: string;
		points: { label: string; detail: string }[];
	};
}
