/** Prepares only verified normalized body evidence or returns a safe body rejection. */
import { validateArticleBody, type PrepareSummaryInputDto, type PreparedSummaryInputResult } from "@techblog/shared";

/** Validates the article boundary and preserves ready source text without recleaning it.
 * @param input - Original title/link and stored body/provenance, including legacy nulls.
 * @returns Ready body-only model input or an explicit body-domain rejection.
 * @throws For malformed required fields or present non-string body.
 */
export function prepareSummaryInput(input: PrepareSummaryInputDto): PreparedSummaryInputResult {
	if (!input || typeof input.title !== "string" || !input.title.trim()) {
		throw new Error("Original article title is required.");
	}
	if (typeof input.link !== "string" || !/^https?:\/\/[^\s]+$/i.test(input.link)) {
		throw new Error("Original HTTP(S) article link is required.");
	}
	let url: URL;
	try { url = new URL(input.link); } catch { throw new Error("Original article link is invalid."); }
	if (url.username || url.password) throw new Error("Article link must not contain credentials.");
	const body = validateArticleBody(input.body, input.bodySource);
	if (!body.valid) return { status: "rejected", reason: body.reason };
	return { status: "ready", source: "body", title: input.title, link: input.link, bodySource: body.bodySource, text: body.body };
}
