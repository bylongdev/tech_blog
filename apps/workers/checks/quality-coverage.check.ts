/** Checks false passes caused by source details omitted from otherwise accurate copy. */
import assert from "node:assert/strict";
import type { QualityInput } from "@techblog/shared";
import { QualityAssessmentAgent } from "../agents/quality/quality-assessment.agent.js";
import { QualityFormatError } from "../agents/quality/quality-result.validator.js";
import { qualitySource } from "../agents/quality/quality-source-passages.js";
import { qualityEvaluator } from "../services/quality/quality-evaluation.service.js";

const maintenance: QualityInput = {
	title: "Iris Stream shifts maintenance for sandbox queues",
	body: "Starting 18 February, Iris Stream will maintain sandbox queues on Wednesdays from 01:00 to 02:30 UTC. Production queues keep their Friday window. Teams with Wednesday load tests can move scheduled jobs in the workspace console.",
	summary: "Iris Stream moves sandbox queue maintenance to Wednesdays, 01:00–02:30 UTC, starting 18 February. Production stays on the Friday schedule.",
	tldr: { headline: "Sandbox queue maintenance moves to Wednesday", context: "", points: [] },
};
const corrected: QualityInput = { ...maintenance,
	tldr: { ...maintenance.tldr, context: "Starting 18 February, the window is 01:00–02:30 UTC." } };
const compile: QualityInput = {
	title: "Sage Build reports lower compile times on a dedicated worker",
	body: "Sage Build compared incremental compilations on one dedicated Linux worker with warm compiler caches. Median time fell from 16 seconds to 14 seconds. The change increased peak memory by about 60 MB. Clean builds were outside the test.",
	summary: "Sage Build reduced median incremental compilation time from 16 to 14 seconds on a dedicated Linux worker with warm caches.",
	tldr: { headline: "Incremental builds ran two seconds faster in the Sage test", context: "The test used one dedicated worker.", points: [] },
};
const correctedCompile: QualityInput = {
	...compile, summary: `${compile.summary} Peak memory increased by about 60 MB.`,
	tldr: { ...compile.tldr, context: "One dedicated worker used about 60 MB more peak memory." },
};
const scorecard = { accuracy: 100, coverage: 90, relevance: 100, clarity: 95, conciseness: 90, language: 100 };
const cards = { summary: scorecard, tldr: { ...scorecard, coverage: 80 }, languageStatus: "MATCH", findings: [], pairContradictions: [] };

/** Builds a present decision and its exact output location.
 * @param outputField - Field that contains the idea.
 * @param outputExcerpt - Excerpt copied from that field.
 * @returns Provider-shaped coverage decision.
 */
function present(outputField: string, outputExcerpt: string) {
	return { status: "PRESENT", outputField, outputExcerpt, reason: "The cited output excerpt covers the source idea." };
}

const missing = { status: "MISSING", outputField: null, outputExcerpt: null, reason: "This text omits the source idea." };
const optional = { status: "NOT_REQUIRED", outputField: null, outputExcerpt: null, reason: "The shorter format can omit this detail." };

/** Builds a supported claim row so the test isolates omissions from claim errors.
 * @param claim - Factual assertion in the corresponding text.
 * @param id - Numbered source passage that supports the assertion.
 * @returns Provider-shaped audit list.
 */
function supported(claim: string, id: number): object[] {
	return [{ claim, status: "SUPPORTED", reason: "The source supports this claim.", evidence: [id] }];
}

/** Exercises the production review gate with controlled provider responses.
 * @returns Completion of the offline regression assertions.
 */
export async function checkQualityCoverage(): Promise<void> {
	let calls = 0;
	let input = maintenance;
	const schedule = "The new Wednesday window starts 18 February and runs from 01:00 to 02:30 UTC.";
	const maintenanceAudit = {
		summary: supported(schedule, 1), "tldr.headline": supported(maintenance.tldr.headline, 1),
	};
	const scheduleCheck = { idea: schedule, sourcePassageId: 1,
		summary: present("summary", "01:00–02:30 UTC, starting 18 February"), tldr: missing };
	const coverageChecks = [scheduleCheck];
	let output: object = { ...cards, coverageChecks, claimChecks: maintenanceAudit };
	const evaluate = qualityEvaluator(new QualityAssessmentAgent({
		async prompt(instructions: string, data: string, schema: Record<string, unknown>): Promise<unknown> {
			calls++;
			assert.deepEqual(JSON.parse(data), { ...input, body: qualitySource(input).body });
			assert.match(instructions, /coverageChecks before scoring/);
			const properties = schema.properties as Record<string, { items: { required: string[] } }>;
			assert.deepEqual(properties.coverageChecks.items.required, ["idea", "sourcePassageId", "summary", "tldr"]);
			return output;
		},
	}));
	const missingSchedule = await evaluate(input);
	assert.equal(calls, 1);
	assert.deepEqual([missingSchedule.summaryTotal, missingSchedule.tldrTotal, missingSchedule.outcome], [9575, 9325, "NEEDS_REVIEW"]);
	assert.deepEqual(missingSchedule.findings, [{ target: "tldr", field: "tldr", relatedField: null,
		code: "ESSENTIAL_COVERAGE_MISSING", reason: `Missing essential source point: ${schedule}`,
		evidence: [qualitySource(input).references[1]], absentSupport: null }]);

	for (const tldr of [present("summary", "01:00–02:30 UTC, starting 18 February"),
		present("tldr.headline", "01:00–02:30 UTC"), present("tldr.context", "01:00–02:30 UTC")]) {
		output = { ...cards, claimChecks: maintenanceAudit, coverageChecks: [{ ...scheduleCheck, tldr }] };
		await assert.rejects(evaluate(input), QualityFormatError);
	}

	input = corrected;
	const complete = [{ ...scheduleCheck, tldr: present("tldr.context", "18 February, the window is  01:00–02:30 UTC") },
		{ idea: "Production retains its Friday window.", sourcePassageId: 2,
			summary: present("summary", "Production stays on the Friday schedule"), tldr: optional }];
	output = { ...cards, claimChecks: { ...maintenanceAudit, "tldr.context": supported(schedule, 1) }, coverageChecks: complete };
	const completeResult = await evaluate(input);
	assert.deepEqual([completeResult.summaryTotal, completeResult.tldrTotal, completeResult.outcome], [9575, 9325, "PASSED"]);
	assert.deepEqual(completeResult.findings, []);

	input = compile;
	const tradeoff = "Peak memory increased by about 60 MB, a trade-off for the faster builds.";
	const benchmarkAudit = { summary: supported("Median time fell from 16 to 14 seconds.", 2),
		"tldr.headline": supported(compile.tldr.headline, 2), "tldr.context": supported(compile.tldr.context, 1) };
	const tradeoffCheck = { idea: tradeoff, sourcePassageId: 3, summary: missing, tldr: missing };
	const tradeoffChecks = [tradeoffCheck];
	const benchmarkResponse = { ...cards, claimChecks: benchmarkAudit, coverageChecks: tradeoffChecks };
	output = benchmarkResponse;
	const missingTradeoff = await evaluate(input);
	assert.equal(missingTradeoff.outcome, "NEEDS_REVIEW");
	assert.deepEqual(missingTradeoff.findings.map(({ target, code }) => [target, code]), [
		["summary", "ESSENTIAL_COVERAGE_MISSING"], ["tldr", "ESSENTIAL_COVERAGE_MISSING"],
	]);

	output = { ...benchmarkResponse, findings: [{ field: "summary", code: "MATERIAL_FACTUAL_ERROR",
		reason: "Synthetic hard failure to verify precedence.", evidence: [2] }] };
	assert.equal((await evaluate(input)).outcome, "FAILED");

	input = correctedCompile;
	output = { ...benchmarkResponse, claimChecks: { ...benchmarkAudit,
		summary: [...benchmarkAudit.summary, ...supported("Peak memory increased by about 60 MB.", 3)],
		"tldr.context": supported("One dedicated worker used about 60 MB more peak memory.", 3) },
	coverageChecks: [{ ...tradeoffCheck, summary: present("summary", "Peak memory increased by about 60 MB"),
		tldr: present("tldr.context", "60 MB more peak memory") }] };
	const completeTradeoff = await evaluate(input);
	assert.deepEqual([completeTradeoff.summaryTotal, completeTradeoff.tldrTotal, completeTradeoff.outcome], [9575, 9325, "PASSED"]);
	assert.deepEqual(completeTradeoff.findings, []);

	input = compile;
	const { coverageChecks: _checks, ...unaudited } = benchmarkResponse;
	const { sourcePassageId: _source, ...uncited } = tradeoffCheck;
	for (const invalid of [unaudited, { ...benchmarkResponse, coverageChecks: [{ ...tradeoffCheck, summary: optional }] },
		{ ...benchmarkResponse, coverageChecks: [uncited] },
		{ ...benchmarkResponse, coverageChecks: [{ ...tradeoffCheck, sourcePassageId: 999 }] },
	]) {
		output = invalid;
		await assert.rejects(evaluate(input), QualityFormatError);
	}
	assert.equal(calls, 12);
	console.log("T031-21 and T031-27 source-first coverage regressions passed (12 controlled requests, no live calls).");
}
