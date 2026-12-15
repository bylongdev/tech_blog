/** Validates, evaluates or reports a private frozen quality benchmark. */
import { fileURLToPath } from "node:url";
import { isAbsolute, relative, sep } from "node:path";
import { realpath } from "node:fs/promises";
import dotenv from "dotenv";
import { BenchmarkError, loadBenchmark } from "../services/quality/benchmark-input.service.js";
import { benchmarkReport, benchmarkResultHash, loadAdjudication } from "../services/quality/benchmark-report.service.js";
import { BenchmarkRun } from "../services/quality/benchmark-run.service.js";
import { requireQualityAssessment, requireQualityAi } from "../config/quality-worker.config.js";

dotenv.config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

/** Runs the explicitly selected operation.
 * @param args - CLI arguments.
 * @returns Completion of validation, evaluation or reporting.
 */
async function main(args: string[]): Promise<void> {
	const [mode] = args[0] === "--" ? args.slice(1) : args;
	if (mode === "evaluate") requireQualityAssessment();
	if ((args[0] === "--" ? args.length !== 2 : args.length !== 1) || !["validate", "evaluate", "report"].includes(mode)) {
		throw new BenchmarkError("Usage: pnpm wk:quality:benchmark validate|evaluate|report");
	}
	const configured = process.env.QUALITY_BENCHMARK_DIR;
	if (!configured || !isAbsolute(configured)) throw new BenchmarkError("Set QUALITY_BENCHMARK_DIR to an absolute private directory.");
	const dir = await realpath(configured);
	const repo = await realpath(fileURLToPath(new URL("../../../", import.meta.url)));
	const location = relative(repo, dir);
	if (!isAbsolute(location) && location !== ".." && !location.startsWith(`..${sep}`)) {
		throw new BenchmarkError("Keep benchmark evidence outside the repository.");
	}

	const input = await loadBenchmark(dir);
	if (mode === "evaluate") requireQualityAi();
	const run = new BenchmarkRun(dir, input.identity);
	await run.verifyIdentity(mode === "evaluate", mode === "report");
	if (mode === "validate") {
		console.log(JSON.stringify({ cases: input.cases.length, identity: input.identity }, null, 2));
		return;
	}
	if (mode === "evaluate") {

		const { qualityEvaluator } = await import("../services/quality/quality-evaluation.service.js");
		const evaluate = qualityEvaluator();
		for (const item of input.cases) await run.evaluate(item, evaluate);
	}
	const predictions = await run.predictions(input.cases);
	if (mode === "evaluate") {
		const reasonReview = [...predictions].flatMap(([caseId, prediction]) =>
			prediction.state === "COMPLETED" && prediction.result.outcome !== "PASSED"
				? [{ caseId, resultHash: benchmarkResultHash(prediction) }] : []);
		console.log(JSON.stringify({ recorded: predictions.size, reasonReview }, null, 2));
		if (predictions.size !== input.cases.length || [...predictions.values()].some(prediction => prediction.state === "ERROR")) process.exitCode = 1;
		return;
	}
	const { matches, reasons } = await loadAdjudication(dir);
	const report = benchmarkReport(input.labels, predictions, matches, reasons);
	console.log(JSON.stringify({ identity: input.identity, ...report }, null, 2));
	if (!report.certified) process.exitCode = 1;
}

try {
	await main(process.argv.slice(2));
} catch (error) {
	const safe = ["QUALITY_ASSESSMENT_PAUSED", "WORKER_AI_DISABLED", "OPENAI_API_KEY_REQUIRED", "WORKER_AI_ENABLED must be true or false."];
	console.error(error instanceof BenchmarkError || error instanceof Error && safe.includes(error.message)
		? error.message : "QUALITY_BENCHMARK_OPERATION_FAILED");
	process.exitCode = 1;
}
