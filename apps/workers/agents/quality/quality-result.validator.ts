/** Defines the provider schema and verifies all returned fields against the evaluated evidence. */
import {
	QUALITY_FINDING_CODES, QUALITY_LANGUAGE_STATUSES, QUALITY_RUBRIC,
	type QualityField, type QualityFinding, type QualityInput, type QualityReference, type RawQualityEvaluation,
} from "@techblog/shared";

export class QualityFormatError extends Error {}

const DIMENSIONS = Object.keys(QUALITY_RUBRIC.weights);
const STRING = { type: "string" };
const INTEGER = { type: "integer" };
const SCORE = { ...INTEGER, minimum: 0, maximum: 100 };
const FINDING_KEYS = ["target", "field", "relatedField", "code", "reason", "evidence", "absentSupport"];
const PROVIDER_FINDING_KEYS = ["field", "code", "reason", "evidence"];
const EDITORIAL_CODES = QUALITY_FINDING_CODES.filter(code => code !== "PAIR_CONTRADICTION" && code !== "ESSENTIAL_COVERAGE_MISSING");
const CLAIM_FINDING_CODES = {
	CONTRADICTED: "MATERIAL_FACTUAL_ERROR", UNSUPPORTED: "INVENTED_CLAIM", UNCERTAIN: "FACTUAL_UNCERTAINTY",
} as const;
const CLAIM_STATUSES = ["SUPPORTED", ...Object.keys(CLAIM_FINDING_CODES)];
const COVERAGE_STATUSES = ["PRESENT", "MISSING", "NOT_REQUIRED"] as const;
const QUALITY_TEXTS = ["summary", "tldr"] as const;

/** Builds a closed schema object.
 * @param properties - Required fields and their schemas.
 * @returns Strict object schema.
 */
function object(properties: Record<string, unknown>): Record<string, unknown> {
	return { type: "object", properties, additionalProperties: false, required: Object.keys(properties) };
}

const CARD = object(Object.fromEntries(DIMENSIONS.map(dimension => [dimension, SCORE])));

/** Lists nonblank copy fields that can be checked or cited.
 * @param input - Generated pair sent to the provider.
 * @returns Exact text indexed by its output field path.
 */
function outputFields(input: QualityInput): Map<QualityField, string> {
	const fields: [QualityField, string][] = [
		["summary", input.summary], ["tldr.headline", input.tldr.headline], ["tldr.context", input.tldr.context],
	];
	input.tldr.points.forEach(({ label, detail }, index) => {
		fields.push([`tldr.points.${index}.label`, label], [`tldr.points.${index}.detail`, detail]);
	});
	return new Map(fields.filter(([, value]) => value.trim()));
}

/** Lists fields the model can select, including only point indexes present in this TL;DR.
 * @param input - Exact pair sent to the provider.
 * @returns Valid input-specific field paths.
 */
function qualityFields(input: QualityInput): QualityField[] {
	return ["summary", "tldr", "tldr.headline", "tldr.context", ...input.tldr.points.flatMap<QualityField>((_, index) => [
		`tldr.points.${index}.label`, `tldr.points.${index}.detail`,
	])];
}

/** Builds a closed provider schema for the pair and its valid field paths.
 * @param input - Exact pair sent to the provider.
 * @param lastSourceId - Highest source passage ID sent to the provider.
 * @returns Structured output schema with constrained paths.
 */
export function qualityOutputSchema(input: QualityInput, lastSourceId: number): Record<string, unknown> {
	const fields = qualityFields(input);
	const auditedFields = [...outputFields(input).keys()];
	const sourceId = { ...INTEGER, minimum: 0, maximum: lastSourceId };
	const evidence = { type: "array", items: sourceId };
	const claim = object({ claim: STRING, status: { ...STRING, enum: CLAIM_STATUSES }, reason: STRING, evidence });
	const coverageTarget = (allowedFields: QualityField[]): Record<string, unknown> => object({
		status: { ...STRING, enum: COVERAGE_STATUSES }, outputField: { type: ["string", "null"], enum: [...allowedFields, null] },
		outputExcerpt: { type: ["string", "null"] }, reason: STRING,
	});
	const coverage = { type: "array", minItems: 1, maxItems: 12,
		items: object({ idea: STRING, sourcePassageId: sourceId,
			summary: coverageTarget(["summary"]), tldr: coverageTarget(auditedFields.filter(field => field !== "summary")) }) };
	return object({
		coverageChecks: coverage,
		claimChecks: object(Object.fromEntries(auditedFields.map(field => [field, { type: "array", items: claim }]))),
		summary: CARD, tldr: CARD, languageStatus: { ...STRING, enum: QUALITY_LANGUAGE_STATUSES },
		findings: { type: "array", items: object({
			field: { ...STRING, enum: fields }, code: { ...STRING, enum: EDITORIAL_CODES }, reason: STRING,
			evidence,
		}) },
		pairContradictions: { type: "array", items: object({
			tldrField: { ...STRING, enum: fields.slice(1) }, reason: STRING, evidence,
		}) },
	});
}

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

/** Resolves provider passage IDs to exact offsets in the source.
 * @param value - IDs selected by the evaluator.
 * @param references - Exact ID-to-source mapping prepared before the call.
 * @returns Verified source offsets with duplicate citations coalesced.
 * @throws If the provider cites an unknown passage.
 */
function resolveEvidence(value: unknown, references: QualityReference[]): QualityReference[] {
	if (!Array.isArray(value) || value.length > 12) throw new QualityFormatError("Invalid evidence list.");
	return [...new Set<unknown>(value)].map(id => {
		if (typeof id !== "number" || !Number.isInteger(id) || id < 0 || id >= references.length) {
			throw new QualityFormatError("Unknown source passage ID.");
		}
		return references[id];
	});
}

/** Validates all required claim checks and converts risky claims to canonical findings.
 * @param value - Provider audit keyed by the actual output fields.
 * @param input - Exact pair and verified source.
 * @param references - Exact ID-to-source mapping prepared before the call.
 * @returns Findings for contradicted, unsupported or unresolved factual claims.
 * @throws When a required field, claim or source reference is missing or invalid.
 */
function auditFindings(value: unknown, input: QualityInput, references: QualityReference[]): QualityFinding[] {
	const fields = [...outputFields(input).keys()];
	if (!exact(value, fields)) throw new QualityFormatError("Missing or unknown audited field.");
	const findings: QualityFinding[] = [];
	const checkedTargets = new Set<"summary" | "tldr">();
	for (const field of fields) {
		const claims = value[field];
		if (!Array.isArray(claims) || claims.length > 30) throw new QualityFormatError("Invalid claim list.");
		if (!claims.length) continue;
		const target = field === "summary" ? "summary" : "tldr";
		checkedTargets.add(target);
		for (const claim of claims) {
			if (!exact(claim, ["claim", "status", "reason", "evidence"])
				|| !explanation(claim.claim) || !explanation(claim.reason) || typeof claim.reason !== "string"
				|| !CLAIM_STATUSES.some(status => status === claim.status)) {
				throw new QualityFormatError("Invalid factual claim check.");
			}
			const evidence = resolveEvidence(claim.evidence, references);
			if ((claim.status === "SUPPORTED" || claim.status === "CONTRADICTED") && !evidence.length) {
				throw new QualityFormatError("A supported or contradicted claim needs source evidence.");
			}
			if (claim.status === "SUPPORTED") continue;
			findings.push({ target, field, relatedField: null, code: CLAIM_FINDING_CODES[claim.status as keyof typeof CLAIM_FINDING_CODES],
				reason: `${claim.claim} — ${claim.reason}`.slice(0, 1000), evidence, absentSupport: evidence.length ? null : claim.reason });
		}
	}
	for (const target of QUALITY_TEXTS) {
		if (checkedTargets.has(target)) continue;
		const reason = `The audit did not identify a factual claim to verify in the ${target === "summary" ? "summary" : "TL;DR"}.`;
		findings.push({ target, field: target, relatedField: null, code: "FACTUAL_UNCERTAINTY", reason, evidence: [], absentSupport: reason });
	}
	return findings;
}

/** Normalizes copied output excerpts for checking them against a specific generated field.
 * @param text - Excerpt or generated field text.
 * @returns Unicode text with normalized whitespace and original punctuation and case.
 */
function normalizeExcerpt(text: string): string {
	return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Validates one text's decision about a source idea and the excerpt supporting a PRESENT decision.
 * @param value - Model decision for this source idea and text.
 * @param target - Output being verified.
 * @param fields - Exact nonblank generated fields.
 * @returns Verified coverage status.
 * @throws If the decision points to the other text or cites text not present in the selected field.
 */
function coverageStatus(value: unknown, target: "summary" | "tldr", fields: Map<QualityField, string>): typeof COVERAGE_STATUSES[number] {
	if (!exact(value, ["status", "outputField", "outputExcerpt", "reason"]) || !explanation(value.reason)) {
		throw new QualityFormatError("Invalid coverage decision.");
	}
	if (value.status === "MISSING" || value.status === "NOT_REQUIRED") {
		if (value.outputField !== null || value.outputExcerpt !== null) {
			throw new QualityFormatError("An absent source idea cannot cite generated text.");
		}
		return value.status;
	}
	if (value.status !== "PRESENT" || typeof value.outputField !== "string"
		|| (value.outputField === "summary") !== (target === "summary")
		|| typeof value.outputExcerpt !== "string" || !explanation(value.outputExcerpt)) {
		throw new QualityFormatError("A present source idea needs an excerpt from the assessed text.");
	}
	const text = fields.get(value.outputField as QualityField);
	if (!text || !normalizeExcerpt(text).includes(normalizeExcerpt(value.outputExcerpt))) {
		throw new QualityFormatError("Coverage excerpt not found in the selected output field.");
	}
	return value.status;
}

/** Validates a source-first checklist with a separate decision for each generated text.
 * @param value - Source ideas and their paired coverage decisions.
 * @param input - Exact generated pair for excerpt validation.
 * @param references - Exact ID-to-source mapping prepared before the call.
 * @returns Findings for grounded omissions that must block a pass.
 * @throws If a source citation or either text's coverage decision is invalid.
 */
function coverageFindings(value: unknown, input: QualityInput, references: QualityReference[]): QualityFinding[] {
	if (!Array.isArray(value) || value.length < 1 || value.length > 12) throw new QualityFormatError("Invalid source coverage checklist.");
	const fields = outputFields(input);
	const requiredTargets = new Set<"summary" | "tldr">();
	const findings: QualityFinding[] = [];
	for (const check of value) {
		if (!exact(check, ["idea", "sourcePassageId", ...QUALITY_TEXTS]) || !explanation(check.idea)) {
			throw new QualityFormatError("Invalid source coverage idea.");
		}
		const evidence = resolveEvidence([check.sourcePassageId], references);
		for (const target of QUALITY_TEXTS) {
			const status = coverageStatus(check[target], target, fields);
			if (status === "NOT_REQUIRED") continue;
			requiredTargets.add(target);
			if (status === "PRESENT") continue;
			findings.push({ target, field: target, relatedField: null, code: "ESSENTIAL_COVERAGE_MISSING",
				reason: `Missing essential source point: ${check.idea}`.slice(0, 1000), evidence, absentSupport: null });
		}
	}
	if (requiredTargets.size !== QUALITY_TEXTS.length) throw new QualityFormatError("Both texts need at least one essential source idea.");
	return findings;
}

/** Normalizes the provider envelope to the stored finding contract.
 * @param value - Untrusted provider response using numbered source citations.
 * @param input - Exact pair and verified source.
 * @param references - Exact ID-to-source mapping prepared before the call.
 * @returns Validated scorecards and resolved findings.
 * @throws If the response or an evidence location is invalid.
 */
export function validateProviderQualityEvaluation(value: unknown, input: QualityInput, references: QualityReference[]): RawQualityEvaluation {
	if (!exact(value, ["claimChecks", "coverageChecks", "summary", "tldr", "languageStatus", "findings", "pairContradictions"])
		|| !Array.isArray(value.findings) || !Array.isArray(value.pairContradictions)
		|| value.findings.length + value.pairContradictions.length > 50) throw new QualityFormatError("Invalid response envelope.");
	const claimFindings = auditFindings(value.claimChecks, input, references);
	const omissions = coverageFindings(value.coverageChecks, input, references);
	const findings = value.findings.map((finding: unknown) => {
		if (!exact(finding, PROVIDER_FINDING_KEYS) || !EDITORIAL_CODES.some(code => code === finding.code)) {
			throw new QualityFormatError("Invalid editorial finding.");
		}
		const target = finding.code === "LANGUAGE_UNCERTAIN" ? "pair"
			: finding.field === "summary" ? "summary" : "tldr";
		const evidence = resolveEvidence(finding.evidence, references);
		return { ...finding, target, relatedField: null,
			evidence, absentSupport: evidence.length ? null : finding.reason };
	});
	const contradictions = value.pairContradictions.map((finding: unknown) => {
		if (!exact(finding, ["tldrField", "reason", "evidence"]) || !validField(finding.tldrField, input)
			|| finding.tldrField === "summary") throw new QualityFormatError("Invalid pair contradiction.");
		const evidence = resolveEvidence(finding.evidence, references);
		return { target: "pair", field: finding.tldrField, relatedField: "summary", code: "PAIR_CONTRADICTION",
			reason: finding.reason, evidence, absentSupport: evidence.length ? null : finding.reason };
	});
	return validateQualityEvaluation({ summary: value.summary, tldr: value.tldr, languageStatus: value.languageStatus,
		findings: [...claimFindings, ...omissions, ...findings, ...contradictions] }, input);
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
