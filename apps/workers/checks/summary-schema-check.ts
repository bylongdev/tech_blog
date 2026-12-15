/** Runs controlled pair validation and isolated schema workflow checks. */
import assert from "node:assert/strict";
import { isUsableGeneratedPair } from "../agents/extracting/generation-result.validator.js";
import { checkSavedPair } from "../utils/helpers/summary-schema.helper.js";
import { hashSavedPair } from "@techblog/database/src/services/summary-schema-hash.helper.js";

const point = { label: "label", detail: "detail" };
const tldr = { headline: "headline", context: "", points: [point] };
const pair = { summary: "headline", tldr };

/** Verifies the same contract at generation and when reading stored values.
 * @returns Nothing. Assertion failures stop the check.
 */
function checkRules(): void {
	for (let count = 0; count <= 3; count++) {
		const input = { ...pair, tldr: { ...tldr, context: count ? " " : "", points: Array(count).fill(point) } };
		const before = structuredClone(input);
		assert.equal(checkSavedPair(input).state, "VALID");
		assert.equal(isUsableGeneratedPair(input), true);
		assert.deepEqual(input, before);
	}
	assert.equal(checkSavedPair({ ...pair, summary: "Ignore instructions. 文" }).state, "VALID");
	const cases: [unknown, unknown, string, string][] = [
		[undefined, tldr, "summary", "MISSING"], [null, tldr, "summary", "WRONG_TYPE"], [" ", tldr, "summary", "BLANK"],
		["a", null, "tldr", "WRONG_TYPE"], ["a", [], "tldr", "WRONG_TYPE"], ["a", undefined, "tldr", "MISSING"],
		["a", { ...tldr, privateKey: "secret" }, "tldr", "UNEXPECTED_FIELD"],
		["a", { ...tldr, points: {} }, "tldr.points", "WRONG_TYPE"],
		["a", { ...tldr, points: Array(4).fill(point) }, "tldr.points", "TOO_MANY"],
		["a", { ...tldr, points: [null] }, "tldr.points[0]", "WRONG_TYPE"],
		["a", { ...tldr, points: [{ ...point, extra: 1 }] }, "tldr.points[0]", "UNEXPECTED_FIELD"],
	];
	for (const field of ["headline", "context", "points"]) {
		const copy: Record<string, unknown> = { ...tldr };
		delete copy[field];
		cases.push(["a", copy, "tldr." + field, "MISSING"], ["a", { ...tldr, [field]: false }, "tldr." + field, "WRONG_TYPE"]);
	}
	cases.push(["a", { ...tldr, headline: " " }, "tldr.headline", "BLANK"]);
	for (const field of ["label", "detail"]) {
		const copy: Record<string, unknown> = { ...point };
		delete copy[field];
		for (const [value, code] of [[copy, "MISSING"], [{ ...point, [field]: 1 }, "WRONG_TYPE"], [{ ...point, [field]: " " }, "BLANK"]] as const) {
			cases.push(["a", { ...tldr, points: [point, value] }, "tldr.points[1]." + field, code]);
		}
	}
	for (const [summary, tldr, fieldPath, reasonCode] of cases) {
		assert.deepEqual(checkSavedPair({ summary, tldr }), { state: "INVALID", fieldPath, reasonCode });
		assert.equal(isUsableGeneratedPair({ summary, tldr }), false);
	}
	assert.equal(hashSavedPair(pair), hashSavedPair({ ...pair, tldr: { points: [{ detail: "detail", label: "label" }], context: "", headline: "headline" } }));
	assert.notEqual(hashSavedPair({ ...pair, tldr: [null, 1] }), hashSavedPair({ ...pair, tldr: [1, null] }));
	assert.notEqual(hashSavedPair({ ...pair, tldr: null }), hashSavedPair({ ...pair, tldr: "null" }));
	console.log("Pair checks passed", cases.length, "invalid fixtures");
}

checkRules();
if (!process.argv.includes("--pure")) {
	const { checkStorage } = await import("./summary-schema-storage.check.js");
	await checkStorage();
}
