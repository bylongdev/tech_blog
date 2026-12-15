/** Checks the T031 false pass through the single-call evaluator and scoring path. */
import assert from "node:assert/strict";
import type { QualityInput } from "@techblog/shared";
import { QualityAssessmentAgent } from "../agents/quality/quality-assessment.agent.js";
import { QualityFormatError } from "../agents/quality/quality-result.validator.js";
import { qualitySource } from "../agents/quality/quality-source-passages.js";
import { qualityEvaluator } from "../services/quality/quality-evaluation.service.js";

const input: QualityInput = {
	title: "Vela Catalog reduces stale inventory notifications",
	body: "Vela Catalog moved its inventory poll from every 20 minutes to every five minutes for one pilot warehouse. Over two weeks, the daily median count of stale inventory notifications fell from 24 to 9. The team observed the same total order volume, but did not test other sites. Some notifications still arrived late when partner feeds were delayed. The support desk classified incidents using the same rule for both schedules. The team did not change stock counts, ordering rules or data sources during the pilot. Operations staff attributed the remaining cases to partner feeds that updated less frequently than the warehouse poll.",
	summary: "Vela Catalog rolled five-minute polling out to all warehouses and cut stale notifications from a daily median of 24 to 9.",
	tldr: { headline: "Five-minute polling eliminated stale inventory notifications in the pilot", context: "The trial ran for two weeks.", points: [] },
};
const correct: QualityInput = {
	...input,
	summary: "Vela Catalog switched to five-minute polling at one pilot warehouse. The daily median of stale inventory notifications fell from 24 to 9.",
	tldr: { ...input.tldr, headline: "Stale inventory notifications fell from 24 to 9 per day at the median in one warehouse pilot" },
};
const source = qualitySource(input);
const present = { status: "PRESENT", reason: "The main result is discussed in this text." };
const mainEvent = { idea: "The pilot measured changes in stale notifications.", sourcePassageId: 2,
	tldr: { ...present, outputField: "tldr.headline", outputExcerpt: "stale inventory notifications" } };
const wrongCoverage = [{ ...mainEvent, summary: { ...present, outputField: "summary", outputExcerpt: "stale notifications" } }];
const correctCoverage = [{ ...mainEvent, summary: { ...present, outputField: "summary", outputExcerpt: "stale inventory notifications" },
	tldr: { ...mainEvent.tldr, outputExcerpt: "Stale inventory notifications" } }];
const originalCards = {
	summary: { accuracy: 90, coverage: 85, relevance: 85, clarity: 80, conciseness: 90, language: 95 },
	tldr: { accuracy: 85, coverage: 80, relevance: 80, clarity: 90, conciseness: 95, language: 95 },
	languageStatus: "MATCH", findings: [], pairContradictions: [],
};

/** Builds a provider claim check with numbered evidence.
 * @param claim - Assertion from the assessed field.
 * @param evidence - Source passage IDs.
 * @param status - Controlled evaluator's factual decision.
 * @returns Provider-shaped claim check.
 */
function fact(claim: string, evidence: number[], status = "SUPPORTED"): object {
	return { claim, status, reason: "Check this assertion against the cited source.", evidence };
}

/** Checks factual gating using the real normalization and scoring path with synthetic provider results.
 * @returns Completion of offline assertions.
 */
export async function checkQualityClaims(): Promise<void> {
	let calls = 0;
	let activeInput = input;
	const context = [fact("The trial ran for two weeks.", [2])];
	const wrongChecks = {
		summary: [fact("Vela Catalog rolled five-minute polling out to all warehouses.", [1, 3], "CONTRADICTED"),
			fact("Stale notifications dropped from a daily median of 24 to 9.", [2])],
		"tldr.headline": [fact(`${input.tldr.headline}.`, [2, 4], "CONTRADICTED")],
		"tldr.context": context,
	};
	const correctChecks = {
		summary: [fact("switched to five-minute polling at one pilot warehouse", [1]),
			fact("The daily median of stale inventory notifications fell from 24 to 9", [2])],
		"tldr.headline": [fact(`${correct.tldr.headline}.`, [1, 2])],
		"tldr.context": context,
	};
	let output: object = { ...originalCards, claimChecks: wrongChecks, coverageChecks: wrongCoverage };
	const evaluate = qualityEvaluator(new QualityAssessmentAgent({
		async prompt(instructions: string, data: string, schema: Record<string, unknown>): Promise<unknown> {
			calls++;
			assert.deepEqual(JSON.parse(data), { ...activeInput, body: source.body });
			assert.match(instructions, /claimChecks before scoring/);
			const properties = schema.properties as Record<string, { required: string[] }>;
			assert.deepEqual(properties.claimChecks.required, ["summary", "tldr.headline", "tldr.context"]);
			return output;
		},
	}));

	const failed = await evaluate(input);
	assert.equal(calls, 1);
	assert.deepEqual([failed.summaryTotal, failed.tldrTotal, failed.outcome], [8675, 8525, "FAILED"]);
	assert.deepEqual(failed.findings.map(({ field, code }) => [field, code]), [
		["summary", "MATERIAL_FACTUAL_ERROR"], ["tldr.headline", "MATERIAL_FACTUAL_ERROR"],
	]);
	assert.deepEqual(failed.findings.map(({ evidence }) => evidence.map(({ start, end }) => input.body.slice(start, end))), [
		[source.body[0].text, source.body[2].text], [source.body[1].text, source.body[3].text],
	]);
	assert.doesNotMatch(source.body[1].text, /The trial ran for two weeks/);
	assert.match(source.body[1].text, /Over two weeks/);

	activeInput = correct;
	const correctResponse = { ...originalCards, coverageChecks: correctCoverage };
	output = { ...correctResponse, claimChecks: correctChecks };
	const passed = await evaluate(correct);
	assert.equal(calls, 2);
	assert.deepEqual([passed.summaryTotal, passed.tldrTotal, passed.outcome], [8675, 8525, "PASSED"]);
	assert.deepEqual(passed.findings, []);

	const headline = correct.tldr.headline;
	output = { ...correctResponse, claimChecks: { ...correctChecks,
		"tldr.headline": [fact(headline, [], "UNCERTAIN")] } };
	assert.equal((await evaluate(correct)).outcome, "NEEDS_REVIEW");
	output = { ...correctResponse, claimChecks: { ...correctChecks,
		"tldr.headline": [fact(headline, [], "UNSUPPORTED")] } };
	assert.equal((await evaluate(correct)).outcome, "FAILED");
	output = { ...correctResponse, claimChecks: { ...correctChecks, summary: [] } };
	assert.equal((await evaluate(correct)).outcome, "NEEDS_REVIEW");

	for (const invalid of [correctResponse, { ...correctResponse, claimChecks: { summary: correctChecks.summary } },
		{ ...correctResponse, claimChecks: { ...correctChecks, "tldr.headline": [fact(headline, [])] } },
		{ ...correctResponse, claimChecks: { ...correctChecks, "tldr.headline": [fact(" ", [2])] } },
		{ ...correctResponse, claimChecks: { ...correctChecks, "tldr.headline": [fact(headline, [source.references.length], "CONTRADICTED")] } },
	]) {
		output = invalid;
		await assert.rejects(evaluate(correct), QualityFormatError);
	}
	assert.equal(calls, 10);
	console.log("T031-40 regression passed for the false and corrected pair, uncertainty and incomplete evidence (10 controlled requests).");
}
