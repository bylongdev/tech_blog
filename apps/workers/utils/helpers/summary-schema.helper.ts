/** Checks saved pair structure without normalization or AI dependencies. */
import type { SavedPair, SchemaDecision, SchemaPath, SchemaViolation } from "@techblog/shared";

/** Builds a diagnostic without exposing the submitted input.
 * @param fieldPath - Known path.
 * @param reasonCode - Failed rule.
 * @returns Invalid decision.
 */
function invalid(fieldPath: SchemaPath, reasonCode: SchemaViolation): SchemaDecision {
	return { state: "INVALID", fieldPath, reasonCode };
}

/** Checks a required string.
 * @param value - Stored field.
 * @param path - Contract path.
 * @returns First issue, if any.
 */
function required(value: unknown, path: SchemaPath): SchemaDecision | undefined {
	if (typeof value !== "string") return invalid(path, value === undefined ? "MISSING" : "WRONG_TYPE");
	if (!value.trim()) return invalid(path, "BLANK");
}

/** Checks the object shape of a JSON value.
 * @param value - Submitted field.
 * @returns Whether named properties can be checked.
 */
function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Validates precisely the fields shared by generation and downstream readers.
 * @param pair - Untrusted saved values.
 * @returns First safe failure or a valid decision.
 */
export function checkSavedPair({ summary, tldr }: SavedPair): SchemaDecision {
	const issue = required(summary, "summary");
	if (issue) return issue;
	if (!record(tldr)) return invalid("tldr", tldr === undefined ? "MISSING" : "WRONG_TYPE");
	for (const key of ["headline", "context", "points"] as const) {
		if (!Object.hasOwn(tldr, key)) return invalid(`tldr.${key}`, "MISSING");
	}
	if (Object.keys(tldr).length !== 3) return invalid("tldr", "UNEXPECTED_FIELD");
	const headline = required(tldr.headline, "tldr.headline");
	if (headline) return headline;
	if (typeof tldr.context !== "string") return invalid("tldr.context", "WRONG_TYPE");
	if (!Array.isArray(tldr.points)) return invalid("tldr.points", "WRONG_TYPE");
	if (tldr.points.length > 3) return invalid("tldr.points", "TOO_MANY");
	for (const [index, point] of tldr.points.entries()) {
		const path = `tldr.points[${index}]` as const;
		if (!record(point)) return invalid(path, "WRONG_TYPE");
		for (const key of ["label", "detail"] as const) {
			if (!Object.hasOwn(point, key)) return invalid(`${path}.${key}`, "MISSING");
		}
		if (Object.keys(point).length !== 2) return invalid(path, "UNEXPECTED_FIELD");
		const error = required(point.label, `${path}.label`) ?? required(point.detail, `${path}.detail`);
		if (error) return error;
	}
	return { state: "VALID", fieldPath: null, reasonCode: null };
}
