/** Defines the combined generation contract and controlled vocabularies. */
export const ARTICLE_CATEGORIES = [
  "AI",
  "Programming",
  "Web Development",
  "Mobile Development",
  "Cloud",
  "DevOps",
  "Security",
  "Data & AI Engineering",
  "Developer Tools",
  "Infrastructure",
  "Databases",
  "Startups & Business",
  "Other"
] as const;
export const ARTICLE_CLASSES = [
  "announcement",
  "release",
  "update",
  "tutorial",
  "guide",
  "analysis",
  "case-study",
  "benchmark",
  "research",
  "security-advisory",
  "incident",
  "funding",
  "acquisition",
  "partnership",
  "opinion",
  "other"
] as const;

export interface MetadataArticleDTO {
	category: typeof ARTICLE_CATEGORIES[number];
	subCategory: string | null;
	class: typeof ARTICLE_CLASSES[number];
	entities: string[];
	products: string[];
	event: string | null;
}

export type GeneratedArticleDto = {
	status: "generated";
	metadata: MetadataArticleDTO;
	summary: string;
	tldr: { headline: string; context: string; points: { label: string; detail: string }[] };
};

export type GenerationResultDto = GeneratedArticleDto | {
	status: "not_summarizable";
	reason: "INSUFFICIENT_INFORMATION";
};
