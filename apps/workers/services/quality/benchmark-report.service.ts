/** Reports benchmark agreement and human adjudication without contacting the evaluator. */
import { z } from "zod";
import { type QualityErrorReason, type QualityResult } from "@techblog/shared";
import { BENCHMARK_DIGEST, BENCHMARK_ID, BenchmarkError, digest, readBenchmarkFile, type BenchmarkLabel } from "./benchmark-input.service.js";

const MATCH = z.strictObject({
	caseId: BENCHMARK_ID, defectId: BENCHMARK_ID, decision: z.enum(["MATCHED", "MISSED"]),
	findingIndex: z.number().int().nonnegative().nullable(),
});
const REASON = z.strictObject({ caseId: BENCHMARK_ID, resultHash: BENCHMARK_DIGEST, actionable: z.boolean() });
type Match = z.infer<typeof MATCH>;
type Reason = z.infer<typeof REASON>;
export type BenchmarkPrediction =
	| { attempt: number; state: "COMPLETED"; result: QualityResult }
	| { attempt: number; state: "ERROR"; reason: QualityErrorReason };
const FACTUAL_CODES = new Set(["INVENTED_CLAIM", "MATERIAL_FACTUAL_ERROR", "DISTORTED_CONCLUSION", "UNSUPPORTED_CERTAINTY"]);

/** Fingerprints one frozen prediction for human reason reviews.
 * @param prediction - Completed prediction to adjudicate.
 * @returns Exact result digest.
 */
export function benchmarkResultHash(prediction: Extract<BenchmarkPrediction, { state: "COMPLETED" }>): string {
	return digest(JSON.stringify(prediction.result));
}

/** Reads the private human decision files.
 * @param dir - Private benchmark directory.
 * @returns Unique-row candidates for subsequent report validation.
 */
export async function loadAdjudication(dir: string): Promise<{ matches: Match[]; reasons: Reason[] }> {
	const [matches, reasons] = await Promise.all([
		readBenchmarkFile(dir, "matches.jsonl", MATCH, true),
		readBenchmarkFile(dir, "reasons.jsonl", REASON, true),
	]);
	return { matches: matches.rows, reasons: reasons.rows };
}

/** Computes exact pass criteria before formatting a readable percentage.
 * @param numerator - Count that satisfies the metric.
 * @param denominator - Full reference count.
 * @param threshold - Percentage threshold.
 * @param maximum - Whether smaller is better.
 * @returns Raw counts, percentage and threshold decision.
 */
function metric(numerator: number, denominator: number, threshold: number, maximum = false): {
	numerator: number; denominator: number; percentage: number | null; passes: boolean;
} {
	return {
		numerator, denominator,
		percentage: denominator ? Math.round(numerator * 10_000 / denominator) / 100 : null,
		passes: denominator > 0 && (maximum ? numerator * 100 <= threshold * denominator : numerator * 100 >= threshold * denominator),
	};
}

/** Reports all editorial gates for a frozen run with explicit human decisions.
 * @param labels - Frozen reference judgments.
 * @param predictions - Final results or terminal operational failures.
 * @param matches - Human decision for every annotated defect.
 * @param reasons - Human review for each predicted non-pass.
 * @returns Counts, percentages, disagreements, failures and certification status.
 */
export function benchmarkReport(labels: BenchmarkLabel[], predictions: Map<string, BenchmarkPrediction>, matches: Match[], reasons: Reason[]) {
	const byCase = new Map(labels.map(label => [label.caseId, label]));
	const expectedDefects = new Map<string, BenchmarkLabel["defects"][number]>(labels.flatMap(label => label.defects.map(defect => [`${label.caseId}:${defect.defectId}`, defect] as const)));
	if (labels.length !== 40 || byCase.size !== 40 || expectedDefects.size < 20
		|| [...predictions.keys()].some(caseId => !byCase.has(caseId))) throw new BenchmarkError("Invalid reference or prediction coverage.");

	const reviewedDefects = new Set<string>();
	const usedFindings = new Set<string>();
	let detected = 0;
	for (const match of matches) {
		const key = `${match.caseId}:${match.defectId}`;
		const defect = expectedDefects.get(key);
		if (!defect || reviewedDefects.has(key)) throw new BenchmarkError("Duplicate or unknown defect decision.");
		reviewedDefects.add(key);
		if (match.decision === "MISSED" && match.findingIndex === null) continue;
		const prediction = predictions.get(match.caseId);
		const index = match.findingIndex;
		const finding = prediction?.state === "COMPLETED" && index !== null ? prediction.result.findings[index] : undefined;
		const findingKey = `${match.caseId}:${index}`;
		if (match.decision !== "MATCHED" || !finding || usedFindings.has(findingKey) || !FACTUAL_CODES.has(finding.code)
			|| (finding.field !== defect.field && finding.relatedField !== defect.field)) throw new BenchmarkError("Invalid matched finding.");
		usedFindings.add(findingKey);
		detected++;
	}

	const reviewedReasons = new Set<string>();
	let actionable = 0;
	for (const review of reasons) {
		const prediction = predictions.get(review.caseId);
		if (reviewedReasons.has(review.caseId) || prediction?.state !== "COMPLETED" || prediction.result.outcome === "PASSED"
			|| review.resultHash !== benchmarkResultHash(prediction)) throw new BenchmarkError("Duplicate, unexpected or outdated reason review.");
		reviewedReasons.add(review.caseId);
		if (review.actionable && prediction.result.findings.length > 0) actionable++;
	}

	let falsePasses = 0;
	let nonPasses = 0;
	let predictedNonPasses = 0;
	const disagreements: string[] = [];
	const incomplete: string[] = [];
	const operationalFailures: { caseId: string; attempt: number; reason: string }[] = [];
	for (const label of labels) {
		const prediction = predictions.get(label.caseId);
		const outcome = prediction?.state === "COMPLETED" ? prediction.result.outcome : undefined;
		if (label.outcome !== "PASSED") {
			nonPasses++;
			if (outcome === "PASSED") falsePasses++;
		}
		if (outcome && outcome !== "PASSED") predictedNonPasses++;
		if (outcome !== label.outcome) disagreements.push(label.caseId);
		if (!prediction) incomplete.push(label.caseId);
		if (prediction?.state === "ERROR") operationalFailures.push({ caseId: label.caseId, attempt: prediction.attempt, reason: prediction.reason });
	}
	const defectDetection = metric(detected, expectedDefects.size, 95);
	const falsePassRate = metric(falsePasses, nonPasses, 5, true);
	const agreement = metric(labels.length - disagreements.length, labels.length, 85);
	const actionableReasons = metric(actionable, predictedNonPasses, 100);
	const missingDefectDecisions = [...expectedDefects.keys()].filter(key => !reviewedDefects.has(key));
	const missingReasonReviews = [...predictions].filter(([id, prediction]) => prediction.state === "COMPLETED"
		&& prediction.result.outcome !== "PASSED" && !reviewedReasons.has(id)).map(([id]) => id);
	const evidenceComplete = nonPasses === 20 && incomplete.length === 0 && operationalFailures.length === 0
		&& missingDefectDecisions.length === 0 && missingReasonReviews.length === 0 && predictedNonPasses > 0;
	return {
		defectDetection, falsePassRate, agreement, actionableReasons, disagreements, incomplete, operationalFailures,
		missingDefectDecisions, missingReasonReviews, evidenceComplete,
		certified: evidenceComplete && [defectDetection, falsePassRate, agreement, actionableReasons].every(gate => gate.passes),
	};
}
