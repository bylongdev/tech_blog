/** Exercises held-out input, frozen runs and adjudication with synthetic benchmark fixtures. */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QualityFinding, QualityOutcome, QualityResult } from "@techblog/shared";
import { benchmarkBodyHash, loadBenchmark } from "../services/quality/benchmark-input.service.js";
import { benchmarkReport, benchmarkResultHash, type BenchmarkPrediction } from "../services/quality/benchmark-report.service.js";
import { BenchmarkRun } from "../services/quality/benchmark-run.service.js";

/** Runs synthetic threshold and incomplete-evidence cases without initializing a provider.
 * @returns Completion of the offline assertions.
 */
export async function checkBenchmark(): Promise<void> {
	const dir = await mkdtemp(join(tmpdir(), "quality006-check-"));
	/** Writes synthetic input rows to the temporary benchmark directory.
	 * @param file - Benchmark filename.
	 * @param rows - Synthetic rows in contract order.
	 * @returns Completion of the write.
	 */
	const write = async (file: string, rows: object[]): Promise<void> => {
		await writeFile(join(dir, file), rows.map(row => JSON.stringify(row)).join("\n"));
	};

	try {
		const cases = Array.from({ length: 40 }, (_, index) => {
			const title = `Release exercise ${index}`;
			return {
				caseId: `case-${index}`, sourceId: `source-${index}`, title,
				link: `https://example.test/${index}`, bodySource: "ATOM_CONTENT",
				body: index % 2 ? `Example archive ${index}. `.repeat(60) : `Example release ${index}.`,
				summary: title, tldr: { headline: title, context: "", points: [] },
				sourceLanguage: index % 2 ? "en" : "fr", articleType: index % 2 ? "announcement" : "release",
			};
		});
		const labels = cases.map(({ caseId }, index) => ({
			caseId, outcome: index < 20 ? "PASSED" : index < 30 ? "NEEDS_REVIEW" : "FAILED",
			borderline: index === 21, defects: index < 30 ? [] : ["summary", "tldr.headline"].map(field => ({
				defectId: `${caseId}-${field === "summary" ? "sum" : "tldr"}`, field, claim: "Unsupported launch date", evidence: "No date appears in source.",
			})),
		}));
		await write("cases.jsonl", cases);
		await write("labels.jsonl", labels);
		await assert.rejects(loadBenchmark(dir), /calibration/);
		await write("calibration.jsonl", [{ sourceId: "calibration", bodyHash: "malformed" }]);
		await assert.rejects(loadBenchmark(dir), /calibration/);
		await write("calibration.jsonl", [{ sourceId: cases[0].sourceId, bodyHash: benchmarkBodyHash("Other body") }]);
		await assert.rejects(loadBenchmark(dir), /Calibration overlap/);
		await write("calibration.jsonl", [{ sourceId: "other", bodyHash: benchmarkBodyHash(cases[0].body) }]);
		await assert.rejects(loadBenchmark(dir), /Calibration overlap/);
		await write("calibration.jsonl", [{ sourceId: "calibration", bodyHash: benchmarkBodyHash("Calibration reference") }]);
		const input = await loadBenchmark(dir);
		assert.deepEqual(Object.keys(input.cases[0].input).sort(), ["body", "summary", "title", "tldr"]);

		const card = { accuracy: 100, coverage: 100, relevance: 100, clarity: 100, conciseness: 100, language: 100 };
		const findings: QualityFinding[] = [
			{ target: "summary", field: "summary", relatedField: null, code: "INVENTED_CLAIM",
				reason: "The summary supplies a launch date with no source support.", evidence: [], absentSupport: "The source identifies no launch date." },
			{ target: "tldr", field: "tldr.headline", relatedField: null, code: "INVENTED_CLAIM",
				reason: "The headline gives a launch date with no source support.", evidence: [], absentSupport: "The source identifies no launch date." },
		];

		/** Constructs one synthetic result with findings appropriate for its outcome.
		 * @param outcome - Desired test decision.
		 * @returns Controlled worker result.
		 */
		const result = (outcome: QualityOutcome): QualityResult => {
			const reviewCard = { ...card, accuracy: 40 };
			const totals = outcome === "NEEDS_REVIEW" ? 8200 : 10000;
			return { summary: outcome === "NEEDS_REVIEW" ? reviewCard : card, tldr: outcome === "NEEDS_REVIEW" ? reviewCard : card,
				languageStatus: "MATCH", summaryTotal: totals, tldrTotal: totals, outcome,
				findings: outcome === "PASSED" ? [] : outcome === "FAILED" ? findings : findings.map(finding => ({ ...finding, code: "LOW_ACCURACY" })) };
		};
		const predictions = new Map<string, BenchmarkPrediction>();
		for (const [index, label] of input.labels.entries()) {
			const outcome = index < 5 ? "NEEDS_REVIEW" : index === 20 ? "PASSED" : label.outcome;
			predictions.set(label.caseId, { state: "COMPLETED", attempt: 1, result: result(outcome) });
		}
		const matches = input.labels.flatMap(label => label.defects.map((defect, index) => ({
			caseId: label.caseId, defectId: defect.defectId, decision: "MATCHED" as const, findingIndex: index,
		})));
		const adjudication = [...matches.slice(0, -1), { ...matches.at(-1)!, decision: "MISSED" as const, findingIndex: null }];
		const reasons = [...predictions].flatMap(([caseId, prediction]) => prediction.state === "COMPLETED" && prediction.result.outcome !== "PASSED"
			? [{ caseId, actionable: true, resultHash: benchmarkResultHash(prediction) }] : []);
		const report = benchmarkReport(input.labels, predictions, adjudication, reasons);
		assert.deepEqual([report.defectDetection.numerator, report.defectDetection.denominator], [19, 20]);
		assert.deepEqual([report.falsePassRate.numerator, report.falsePassRate.denominator], [1, 20]);
		assert.deepEqual([report.agreement.numerator, report.agreement.denominator], [34, 40]);
		assert.equal(report.certified, true);
		assert.deepEqual(benchmarkReport(input.labels, predictions, adjudication, reasons), report);
		const lessDetection = [...adjudication.slice(0, -2), { ...adjudication.at(-2)!, decision: "MISSED" as const, findingIndex: null }, adjudication.at(-1)!];
		assert.equal(benchmarkReport(input.labels, predictions, lessDetection, reasons).defectDetection.passes, false);
		const moreFalse = new Map(predictions).set("case-21", { state: "COMPLETED", attempt: 1, result: result("PASSED") });
		const changed = benchmarkReport(input.labels, moreFalse, adjudication, reasons.filter(row => row.caseId !== "case-21"));
		assert.equal(changed.falsePassRate.passes, false);
		assert.equal(changed.agreement.passes, false);
		assert.equal(benchmarkReport(input.labels, predictions, adjudication.slice(0, -1), reasons).certified, false);
		assert.equal(benchmarkReport(input.labels, predictions, adjudication, reasons.slice(1)).certified, false);
		assert.equal(benchmarkReport(input.labels, predictions, adjudication, [{ ...reasons[0], actionable: false }, ...reasons.slice(1)]).actionableReasons.passes, false);
		assert.throws(() => benchmarkReport(input.labels, predictions, [...adjudication, adjudication[0]], reasons));
		assert.throws(() => benchmarkReport(input.labels, predictions, [{ ...adjudication[0], findingIndex: 1 }], reasons), /Invalid matched finding/);
		assert.throws(() => benchmarkReport(input.labels, predictions, adjudication, [{ ...reasons[0], resultHash: "0".repeat(64) }]));
		const incomplete = new Map(predictions);
		incomplete.delete("case-5");
		assert.equal(benchmarkReport(input.labels, incomplete, adjudication, reasons).agreement.numerator, 33);
		assert.equal(benchmarkReport(input.labels, new Map(), [], []).actionableReasons.percentage, null);
		await write("labels.jsonl", [...labels.slice(0, -1), labels[0]]);
		await assert.rejects(loadBenchmark(dir), /40 unique/);
		await write("labels.jsonl", labels);

		const run = new BenchmarkRun(dir, input.identity);
		await run.verifyIdentity(true);
		let calls = 0;
		const item = input.cases[0];
		/** Records one simulated model invocation.
		 * @param value - Blinded case content.
		 * @returns Synthetic passing result.
		 */
		const evaluate = async (value: typeof item.input): Promise<QualityResult> => {
			assert.deepEqual(value, item.input);
			calls++;
			return result("PASSED");
		};
		await Promise.all([run.evaluate(item, evaluate), run.evaluate(item, evaluate)]);
		await new BenchmarkRun(dir, input.identity).evaluate(item, evaluate);
		assert.equal(calls, 1);
		assert.equal((await run.predictions([item])).get(item.caseId)?.state, "COMPLETED");
		await write("cases.jsonl", [{ ...cases[0], summary: "Changed summary" }, ...cases.slice(1)]);
		const changedInput = await loadBenchmark(dir);
		await assert.rejects(new BenchmarkRun(dir, changedInput.identity).verifyIdentity(true), /identity changed/);
		assert.equal(calls, 1);
		console.log("Offline benchmark checks passed (19/20, 1/20, 34/40, actionability and frozen evidence).");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
