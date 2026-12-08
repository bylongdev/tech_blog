/** Defines verified publisher-body origins and safe body rejection outcomes. */
export type ArticleBodySource = "RSS_CONTENT_ENCODED" | "ATOM_CONTENT";

export type BodyRejectionReason =
	| "MISSING_BODY"
	| "UNVERIFIED_BODY"
	| "EMPTY_BODY"
	| "NAVIGATION_ONLY_BODY";

export type ArticleBodyValidationResult =
	| { valid: true; body: string; bodySource: ArticleBodySource }
	| { valid: false; reason: BodyRejectionReason };
