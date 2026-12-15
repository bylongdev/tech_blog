/** Identifies exact saved pairs independently of article metadata. */
import { createHash } from "node:crypto";
import type { SavedPair } from "@techblog/shared";

/** Orders JSON keys without changing arrays or text.
 * @param value - JSON field from storage.
 * @returns Deterministically ordered JSON value.
 */
function canonical(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonical);
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(Reflect.get(value, key))]));
}

/** Fingerprints only the two persisted fields.
 * @param pair - Pair including potentially malformed JSON.
 * @returns SHA-256 digest of canonical UTF-8 JSON.
 */
export function hashSavedPair({ summary, tldr }: SavedPair): string {
	return createHash("sha256").update(JSON.stringify({ summary: summary ?? null, tldr: canonical(tldr ?? null) })).digest("hex");
}
