/** Fingerprints the committed evidence and generated pair without copying them into assessment rows. */
import { createHash } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";

export type QualitySnapshot = {
	rawArticle: { id: string; title: string; link: string; bodySource: string | null; content: string | null };
	summary: string | null;
	tldr: Prisma.JsonValue;
};

/** Canonicalizes malformed historical JSON while preserving all keys and array positions.
 * @param value - Stored JSON or part of it.
 * @param preferred - Known TL;DR keys in contract order.
 * @returns Canonical JSON with a stable order for extra object keys.
 */
function canonical(value: Prisma.JsonValue, preferred: string[] = []): Prisma.JsonValue {
	if (Array.isArray(value)) return value.map(item => canonical(item));
	if (value === null || typeof value !== "object") return value;
	const extras = Object.keys(value).filter(key => !preferred.includes(key)).sort();
	return Object.fromEntries([...preferred.filter(key => Object.hasOwn(value, key)), ...extras].map(key => {
		const entry = value[key]!;
		return [key, key === "points" && Array.isArray(entry)
			? entry.map(point => canonical(point, ["label", "detail"]))
			: canonical(entry)];
	}));
}

/** Hashes the current stored source and generated fields in the versioned field order.
 * @param snapshot - Exact persisted fields, including nulls and malformed historical values.
 * @returns Lowercase SHA-256 digest of UTF-8 JSON.
 */
export function hashQualityInput({ rawArticle, summary, tldr }: QualitySnapshot): string {
	const { id, title, link, bodySource, content } = rawArticle;
	const value = { id, title, link, bodySource, content, summary, tldr: canonical(tldr, ["headline", "context", "points"]) };
	return createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex");
}
