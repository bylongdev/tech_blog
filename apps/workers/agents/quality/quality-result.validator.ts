/** Defines the provider schema and verifies all returned fields against the evaluated evidence. */
import {
	QUALITY_FINDING_CODES, QUALITY_LANGUAGE_STATUSES, QUALITY_RUBRIC,
	type QualityField, type QualityInput, type RawQualityEvaluation,
} from "@techblog/shared";

export class QualityFormatError extends Error {}

const DIMENSIONS = Object.keys(QUALITY_RUBRIC.weights);
const STRING = { type: "string" };
const NULLABLE_STRING = { type: ["string", "null"] };
const INTEGER = { type: "integer" };
const SCORE = { ...INTEGER, minimum: 0, maximum: 100 };
const FINDING_KEYS = ["target", "field", "relatedField", "code", "reason", "evidence", "absentSupport"];

/** Builds a closed schema object.
 * @param properties - Required fields and their schemas.
 * @returns Strict object schema.
 */
function object(properties: Record<string, unknown>): Record<string, unknown> {
	return { type: "object", properties, additionalProperties: false, required: Object.keys(properties) };
}

const CARD = object(Object.fromEntries(DIMENSIONS.map(dimension => [dimension, SCORE])));
const REFERENCE = object({ source: { ...STRING, enum: ["title", "body"] }, start: INTEGER, end: INTEGER });
export const QUALITY_OUTPUT_SCHEMA = object({
	summary: CARD, tldr: CARD, languageStatus: { ...STRING, enum: QUALITY_LANGUAGE_STATUSES },
	findings: { type: "array", items: object({
		target: { ...STRING, enum: ["summary", "tldr", "pair"] }, field: STRING, relatedField: NULLABLE_STRING,
		code: { ...STRING, enum: QUALITY_FINDING_CODES }, reason: STRING,
		evidence: { type: "array", items: REFERENCE }, absentSupport: NULLABLE_STRING,
	}) },
});

/** Checks an untrusted object for its exact own keys.
 * @param value - Candidate object.
 * @param keys - Required keys.
 * @returns Whether the keys match exactly.
 */
function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value)
		&& Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

/** Validates explanatory text and keeps stored diagnostics bounded.
 * @param value - Model-provided explanation.
 * @returns Whether the explanation is nonblank and bounded.
 */
function explanation(value: unknown): boolean {
	return typeof value === "string" && value.trim().length > 0 && value.length <= 1000;
}

/** Validates a field against the actual pair.
 * @param field - Model field path.
 * @param input - Pair actually sent for evaluation.
 * @returns Whether the field exists in the contract and in this pair.
 */
function validField(field: unknown, input: QualityInput): field is QualityField {
	if (field === "summary" || field === "tldr" || field === "tldr.headline" || field === "tldr.context") return true;
	if (typeof field !== "string") return false;
	const match = /^tldr\.points\.([0-2])\.(label|detail)$/.exec(field);
	return !!match && Number(match[1]) < input.tldr.points.length;
}

/** Checks that a citation identifies visible source evidence.
 * @param value - Evidence reference.
 * @param input - Exact provider input.
 * @returns Whether the offsets reference nonblank title or body text.
 */
function validReference(value: unknown, input: QualityInput): boolean {
	if (!exact(value, ["source", "start", "end"]) || (value.source !== "title" && value.source !== "body")) return false;
	const { start, end } = value;
	const text = input[value.source];
	return typeof start === "number" && typeof end === "number" && Number.isInteger(start) && Number.isInteger(end)
		&& start >= 0 && start < end && end <= text.length && !!text.slice(start, end).trim();
}

/** Checks a finding's code, field relationships and evidence.
 * @param value - Model finding.
 * @param input - Exact provider input.
 * @returns Whether the finding satisfies the evidence contract.
 */
function validFinding(value: unknown, input: QualityInput): boolean {
	if (!exact(value, FINDING_KEYS) || !validField(value.field, input)
		|| !QUALITY_FINDING_CODES.some(code => code === value.code) || !explanation(value.reason)
		|| !Array.isArray(value.evidence) || value.evidence.length > 12
		|| !value.evidence.every(reference => validReference(reference, input))) return false;
	if (value.absentSupport !== null && !explanation(value.absentSupport)) return false;
	if (value.evidence.length === 0 && value.absentSupport === null) return false;

	const fieldIsSummary = value.field === "summary";
	if (value.code === "PAIR_CONTRADICTION") {
		return value.target === "pair" && validField(value.relatedField, input)
			&& (value.relatedField === "summary") !== fieldIsSummary;
	}
	if (value.relatedField !== null) return false;
	if (value.code === "LANGUAGE_UNCERTAIN" && value.target === "pair") return true;
	return value.target === (fieldIsSummary ? "summary" : "tldr");
}

/** Validates one exact six-dimension scorecard.
 * @param value - Model card.
 * @returns Whether every score is an integer in the rubric range.
 */
function validCard(value: unknown): boolean {
	return exact(value, DIMENSIONS) && Object.values(value).every(score =>
		typeof score === "number" && Number.isInteger(score) && score >= 0 && score <= 100);
}

/** Validates the untrusted result and its language consistency.
 * @param value - Parsed provider response.
 * @param input - Exact provider input.
 * @returns Locally validated cards and findings.
 * @throws When an object, score, language decision or finding is invalid.
 */
export function validateQualityEvaluation(value: unknown, input: QualityInput): RawQualityEvaluation {
	if (!exact(value, ["summary", "tldr", "languageStatus", "findings"])
		|| !validCard(value.summary) || !validCard(value.tldr)
		|| !QUALITY_LANGUAGE_STATUSES.some(status => status === value.languageStatus)
		|| !Array.isArray(value.findings) || value.findings.length > 50
		|| !value.findings.every(finding => validFinding(finding, input))) throw new QualityFormatError();

	const result = value as RawQualityEvaluation;
	if ((result.languageStatus === "MISMATCH") !== result.findings.some(finding => finding.code === "WRONG_LANGUAGE")
		|| (result.languageStatus === "INDETERMINATE") !== result.findings.some(finding => finding.code === "LANGUAGE_UNCERTAIN")) {
		throw new QualityFormatError();
	}
	return result;
}
