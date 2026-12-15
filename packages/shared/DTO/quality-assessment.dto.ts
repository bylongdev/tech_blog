/** Defines versioned evaluator, persistence and delivery contracts for quality assessment. */
import type { GeneratedArticleDto } from "./metadataArticleDTO.js";

// Issue a new version for any change to the model, prompt, schema, weights or thresholds.
export const QUALITY_RUBRIC = Object.freeze({
	version: "quality-v9-gpt-4o-mini-2024-07-18",
	model: "gpt-4o-mini-2024-07-18",
	weights: Object.freeze({ accuracy: 30, coverage: 25, relevance: 15, clarity: 15, conciseness: 10, language: 5 }),
	passMinimum: 8500,
	reviewMinimum: 7000,
});

export const QUALITY_HARD_CODES = [
	"INVENTED_CLAIM", "MATERIAL_FACTUAL_ERROR", "DISTORTED_CONCLUSION", "UNSUPPORTED_CERTAINTY",
	"PAIR_CONTRADICTION", "WRONG_LANGUAGE",
] as const;

export const QUALITY_FINDING_CODES = [
	...QUALITY_HARD_CODES, "LOW_ACCURACY", "LOW_COVERAGE", "LOW_RELEVANCE", "LOW_CLARITY",
	"LOW_CONCISENESS", "LOW_LANGUAGE", "LANGUAGE_UNCERTAIN", "FACTUAL_UNCERTAINTY", "ESSENTIAL_COVERAGE_MISSING",
] as const;

export const QUALITY_LANGUAGE_STATUSES = ["MATCH", "INDETERMINATE", "MISMATCH"] as const;
export const QUALITY_OUTCOMES = ["PASSED", "NEEDS_REVIEW", "FAILED"] as const;
export const QUALITY_RETRY_REASONS = ["TIMEOUT", "TRANSPORT", "RATE_LIMIT", "SERVER", "INVALID_FORMAT"] as const;
export type QualityRetryReason = typeof QUALITY_RETRY_REASONS[number];
export type QualitySkipReason = "MISSING_EVIDENCE" | "UNUSABLE_PAIR" | "TERMINAL_GENERATION";
export type QualityErrorReason = QualityRetryReason | "REFUSAL" | "PERMANENT_REQUEST" | "INPUT_TOO_LONG" | "UNKNOWN_COMPLETION";
export type QualityReason = QualitySkipReason | QualityErrorReason | "INPUT_CHANGED" | "RUBRIC_CHANGED";
export type QualityOutcome = typeof QUALITY_OUTCOMES[number];
export type QualityLanguageStatus = typeof QUALITY_LANGUAGE_STATUSES[number];
export type QualityFindingCode = typeof QUALITY_FINDING_CODES[number];
export type QualityScores = Record<keyof typeof QUALITY_RUBRIC.weights, number>;
export type QualityText = "summary" | "tldr";
export type QualityField = "summary" | "tldr" | "tldr.headline" | "tldr.context" | `tldr.points.${number}.${"label" | "detail"}`;
export type QualityReference = { source: "title" | "body"; start: number; end: number };
export type QualityFinding = {
	target: QualityText | "pair";
	field: QualityField;
	relatedField: QualityField | null;
	code: QualityFindingCode;
	reason: string;
	evidence: QualityReference[];
	absentSupport: string | null;
};

export type QualityInput = Pick<GeneratedArticleDto, "summary" | "tldr"> & { title: string; body: string };
export type RawQualityEvaluation = { summary: QualityScores; tldr: QualityScores; languageStatus: QualityLanguageStatus; findings: QualityFinding[] };
export type QualityResult = RawQualityEvaluation & { summaryTotal: number; tldrTotal: number; outcome: QualityOutcome };
export type QualityDelivery = { assessmentId: string };
