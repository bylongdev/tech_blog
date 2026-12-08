/** Normalizes publisher markup once and validates stored body text without recleaning it. */
import type { ArticleBodyValidationResult } from "../DTO/article-body.dto.js";

const HTML_ENTITIES: Readonly<Record<string, string>> = {
	amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: "\u00a0",
};
const NAVIGATION_PROMPTS = ["read more", "continue reading", "read full article", "read the full article"];
const NAVIGATION_SEPARATORS = "[\\s.,;:!?…›»→]";
const NAVIGATION_PHRASE = `(?:${NAVIGATION_PROMPTS.join("|")})`;
const NAVIGATION_ONLY = new RegExp(`^${NAVIGATION_SEPARATORS}*${NAVIGATION_PHRASE}(?:${NAVIGATION_SEPARATORS}+${NAVIGATION_PHRASE})*${NAVIGATION_SEPARATORS}*$`, "i");

/** Decodes one supported reference without interpreting the decoded text again.
 * @param reference - Complete HTML reference.
 * @param name - Named or numeric reference body.
 * @returns Decoded text or the unchanged unsupported/invalid reference.
 */
function decodeReference(reference: string, name: string): string {
	if (!name.startsWith("#")) return HTML_ENTITIES[name.toLowerCase()] ?? reference;
	const hexadecimal = name[1]?.toLowerCase() === "x";
	const codePoint = Number.parseInt(name.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
	if (codePoint <= 0 || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return reference;
	return String.fromCodePoint(codePoint);
}

/** Cleans raw publisher body markup; call once before storage, never on stored plain text.
 * @param body - Native publisher body field.
 * @returns Normalized plain text with preserved word boundaries and decoded literals.
 */
export function normalizeArticleBody(body: string): string {
	if (typeof body !== "string") throw new Error("Publisher body must be a string.");
	return body
		.replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
		.replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
		.replace(/<\/?[a-z][^>]*>/gi, " ")
		.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[\da-f]+);/gi, decodeReference)
		.replace(/\s+/g, " ")
		.trim();
}

/** Checks body eligibility without decoding, stripping, truncating, or mutating stored text.
 * @param body - Normalized body, possibly absent in historical records.
 * @param bodySource - Verified origin, possibly unknown in historical records.
 * @returns A verified body or a stable rejection code.
 * @throws When a present body is not a string.
 */
export function validateArticleBody(body: unknown, bodySource: unknown): ArticleBodyValidationResult {
	if (body === undefined || body === null) return { valid: false, reason: "MISSING_BODY" };
	if (typeof body !== "string") throw new Error("Article body must be a string when present.");
	if (bodySource !== "RSS_CONTENT_ENCODED" && bodySource !== "ATOM_CONTENT") {
		return { valid: false, reason: "UNVERIFIED_BODY" };
	}
	if (!body.trim()) return { valid: false, reason: "EMPTY_BODY" };
	if (NAVIGATION_ONLY.test(body.replace(/\s+/g, " "))) return { valid: false, reason: "NAVIGATION_ONLY_BODY" };
	return { valid: true, body, bodySource };
}
