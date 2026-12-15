/** Validates combined output independently of provider-side schema enforcement. */
import { ARTICLE_CATEGORIES, ARTICLE_CLASSES, type GeneratedArticleDto, type GenerationResultDto } from "@techblog/shared";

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

/** Applies the combined-generation contract to just the text fields.
 * @param pair - Candidate summary and TL;DR values.
 * @returns Whether both persisted texts are usable.
 */
export function isUsableGeneratedPair(pair: { summary: unknown; tldr: unknown }): pair is Pick<GeneratedArticleDto, "summary" | "tldr"> {
	const { summary, tldr } = pair;
	return text(summary) && exact(tldr, ["headline", "context", "points"])
		&& text(tldr.headline) && typeof tldr.context === "string"
		&& Array.isArray(tldr.points) && tldr.points.length <= 3
		&& tldr.points.every(point => exact(point, ["label", "detail"]) && text(point.label) && text(point.detail));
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
	if (!exact(r, ["status", "metadata", "summary", "tldr"]) || r.status !== "generated") throw new GenerationFormatError();
	const m = r.metadata;
	if (!exact(m, ["category", "subCategory", "class", "entities", "products", "event"])
		|| !ARTICLE_CATEGORIES.some(c => c === m.category) || !ARTICLE_CLASSES.some(c => c === m.class)
		|| !(m.subCategory === null || text(m.subCategory)) || !(m.event === null || text(m.event))
		|| !names(m.entities) || !names(m.products)) throw new GenerationFormatError();
	const pair = { summary: r.summary, tldr: r.tldr };
	if (!isUsableGeneratedPair(pair)) throw new GenerationFormatError();
	const t = pair.tldr;
	return { ...r, summary: !t.context.trim() && !t.points.length ? t.headline : r.summary } as GenerationResultDto;
}
