/** Defines body-only preparation and explicit rejection contracts for metadata extraction. */
import type { ArticleBodySource, BodyRejectionReason } from "./article-body.dto.js";

export interface PrepareSummaryInputDto {
	title: string;
	link: string;
	body?: string | null;
	bodySource?: ArticleBodySource | null;
}

export interface ReadySummaryInputDto {
	status: "ready";
	source: "body";
	title: string;
	link: string;
	bodySource: ArticleBodySource;
	text: string;
}

export type PreparedSummaryInputResult =
	| ReadySummaryInputDto
	| { status: "rejected"; reason: BodyRejectionReason };
