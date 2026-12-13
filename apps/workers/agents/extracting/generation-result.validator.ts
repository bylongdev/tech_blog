/** Validates combined output independently of provider-side schema enforcement. */
import { ARTICLE_CATEGORIES, ARTICLE_CLASSES, type GenerationResultDto } from "@techblog/shared";

export class GenerationFormatError extends Error {}
export class InputTooLongError extends Error {}

/** Checks exactly the expected object keys.
 * @param value - Untrusted output.
 * @param keys - Required keys.
 * @returns Whether all and only these keys exist.
 */
function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value)
		&& Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

/** Checks nonblank text.
 * @param value - Candidate field.
 * @returns Whether text is usable.
 */
function text(value: unknown): value is string {
	return typeof value === "string" && !!value.trim();
}

/** Validates unique names while preserving display casing.
 * @param values - Names from one list.
 * @returns Whether all names are valid.
 */
function names(values: unknown): boolean {
	return Array.isArray(values) && values.every(text)
		&& new Set(values.map(name => name.trim().toLowerCase())).size === values.length;
}

/** Validates all generated fields before headline normalization.
 * @param value - Parsed provider envelope.
 * @returns A validated result or a format error.
 */
export function validateGeneration(value: unknown): GenerationResultDto {
	if (!exact(value, ["result"])) throw new GenerationFormatError();
	const r = value.result;
	if (exact(r, ["status", "reason"]) && r.status === "not_summarizable" && r.reason === "INSUFFICIENT_INFORMATION") {
		return { status: r.status, reason: r.reason };
	}
	if (!exact(r, ["status", "metadata", "summary", "tldr"]) || r.status !== "generated" || !text(r.summary)) throw new GenerationFormatError();
	const m = r.metadata;
	const t = r.tldr;
	if (!exact(m, ["category", "subCategory", "class", "entities", "products", "event"])
		|| !ARTICLE_CATEGORIES.some(c => c === m.category) || !ARTICLE_CLASSES.some(c => c === m.class)
		|| !(m.subCategory === null || text(m.subCategory)) || !(m.event === null || text(m.event))
		|| !names(m.entities) || !names(m.products)) throw new GenerationFormatError();
	if (!exact(t, ["headline","context","points"]) || !text(t.headline) || typeof t.context !== "string"
		|| !Array.isArray(t.points) || t.points.length > 3
		|| !t.points.every(p => exact(p, ["label","detail"]) && text(p.label) && text(p.detail))) throw new GenerationFormatError();
	return { ...r, summary: !t.context.trim() && !t.points.length ? t.headline : r.summary } as GenerationResultDto;
}
