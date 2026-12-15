/** Defines safe saved-pair decisions and operator responses. */
export const SUMMARY_SCHEMA_VERSION = "pair-v1";

export interface SavedPair {
	summary: unknown;
	tldr: unknown;
}

export type SchemaPath = "summary" | "tldr" | "tldr.headline" | "tldr.context" | "tldr.points"
	| `tldr.points[${number}]${"" | ".label" | ".detail"}`;

export type SchemaViolation = "MISSING" | "WRONG_TYPE" | "BLANK" | "UNEXPECTED_FIELD" | "TOO_MANY";
export type SchemaDecision =
	| { state: "VALID"; fieldPath: null; reasonCode: null }
	| { state: "INVALID"; fieldPath: SchemaPath; reasonCode: SchemaViolation };

export type SchemaState = "PENDING" | "RUNNING" | "RETRY_WAIT" | "VALID" | "INVALID" | "ERROR" | "SKIPPED";
export type SchemaFailure = "READ_FAILED" | "WRITE_FAILED" | "RETRIES_EXHAUSTED" | "INTERRUPTED";
export interface SchemaStatusDto {
	candidateId: string;
	checkId: string | null;
	rulesVersion: string;
	current: boolean;
	stage: "REGISTRATION" | "VALIDATION";
	state: SchemaState;
	attempts: number;
	fieldPath: string | null;
	reasonCode: string | null;
}
