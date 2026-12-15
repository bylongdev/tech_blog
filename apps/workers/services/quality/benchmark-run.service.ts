/** Persists private benchmark reservations and outcomes without publication database access. */
import { link, mkdir, open, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { QUALITY_RETRY_REASONS, type QualityResult } from "@techblog/shared";
import { validateQualityEvaluation } from "../../agents/quality/quality-result.validator.js";
import { BenchmarkError, digest, type BenchmarkCase, type BenchmarkIdentity } from "./benchmark-input.service.js";
import type { BenchmarkPrediction } from "./benchmark-report.service.js";
import { QUALITY_MAX_ATTEMPTS, qualityFailure, type QualityEvaluator } from "./quality-evaluation.service.js";
import { scoreQuality } from "./quality-scoring.service.js";

const RESERVATION_MS = 120_000;
const RESERVATION = z.strictObject({ expiresAt: z.number().int().positive() });
const OUTCOME = z.discriminatedUnion("state", [
	z.strictObject({ state: z.literal("COMPLETED"), result: z.record(z.string(), z.unknown()) }),
	z.strictObject({ state: z.literal("ERROR"), reason: z.enum([
		...QUALITY_RETRY_REASONS, "REFUSAL", "PERMANENT_REQUEST", "INPUT_TOO_LONG", "UNKNOWN_COMPLETION",
	]) }),
	z.strictObject({ state: z.literal("RETRY_WAIT"), reason: z.enum(QUALITY_RETRY_REASONS), dueAt: z.number().int().positive() }),
]);
type StoredOutcome = Omit<Extract<BenchmarkPrediction, { state: "COMPLETED" }>, "attempt">
	| Omit<Extract<BenchmarkPrediction, { state: "ERROR" }>, "attempt">
	| { state: "RETRY_WAIT"; reason: typeof QUALITY_RETRY_REASONS[number]; dueAt: number };

/** Checks a filesystem error without exposing private paths.
 * @param error - Filesystem failure.
 * @param code - Expected error code.
 * @returns Whether the code matches.
 */
function hasCode(error: unknown, code: string): boolean {
	return error instanceof Error && "code" in error && error.code === code;
}

/** Reads one immutable JSON record when present.
 * @param path - Private state file.
 * @returns Parsed record or undefined when absent.
 */
async function read(path: string): Promise<unknown> {
	try { return JSON.parse(await readFile(path, "utf8")); }
	catch (error) {
		if (hasCode(error, "ENOENT")) return undefined;
		throw new BenchmarkError("Benchmark state cannot be read.");
	}
}

/** Publishes an immutable record after flushing it to storage.
 * @param path - Final unique record path.
 * @param value - Record to write.
 * @returns Whether this process was first to commit the record.
 */
async function create(path: string, value: unknown): Promise<boolean> {
	const staged = `${path}.${randomUUID()}.tmp`;
	const file = await open(staged, "wx", 0o600);
	try {
		try {
			await file.writeFile(JSON.stringify(value), "utf8");
			await file.sync();
		} finally {
			await file.close();
		}
		try { await link(staged, path); }
		catch (error) {
			if (hasCode(error, "EEXIST")) return false;
			throw error;
		}
		return true;
	} finally {
		await unlink(staged);
	}
}

export class BenchmarkRun {
	private readonly runDir: string;

	/** Associates private attempt records with the frozen reference set.
	 * @param dir - Private benchmark directory.
	 * @param identity - File digests and active evaluator identity.
	 */
	constructor(dir: string, private readonly identity: BenchmarkIdentity) {
		this.runDir = join(dir, ".quality-run");
	}

	/** Rejects changes to frozen inputs and optionally initializes a new run.
	 * @param initialize - Whether this explicit evaluate command may create run state.
	 * @param requireFrozen - Whether reporting requires an existing frozen run.
	 * @returns Completion of identity validation.
	 */
	async verifyIdentity(initialize: boolean, requireFrozen = false): Promise<void> {
		const path = join(this.runDir, "identity.json");
		if (initialize) {
			await mkdir(this.runDir, { recursive: true, mode: 0o700 });
			await create(path, this.identity);
		}
		const existing = await read(path);
		if (requireFrozen && existing === undefined) throw new BenchmarkError("No frozen benchmark run is available.");
		if (existing !== undefined && !isDeepStrictEqual(existing, this.identity)) throw new BenchmarkError("Frozen benchmark identity changed.");
	}

	/** Reads known terminal outcomes without changing any private records.
	 * @param cases - Blinded case identities and evaluator inputs.
	 * @returns Validated results and recorded operational failures.
	 */
	async predictions(cases: BenchmarkCase[]): Promise<Map<string, BenchmarkPrediction>> {
		const predictions = new Map<string, BenchmarkPrediction>();
		for (const item of cases) {
			for (let attempt = 1; attempt <= QUALITY_MAX_ATTEMPTS; attempt++) {
				const outcome = await this.outcome(item, this.base(item, attempt));
				if (!outcome) break;
				if (outcome.state === "RETRY_WAIT") continue;
				predictions.set(item.caseId, { ...outcome, attempt });
				break;
			}
		}
		return predictions;
	}

	/** Evaluates or resumes one blinded case within its durable three-attempt budget.
	 * @param item - Frozen case containing only evaluator inputs and a local ID.
	 * @param evaluate - Shared worker evaluator.
	 * @returns Completion, or a skipped case owned by another process.
	 */
	async evaluate(item: BenchmarkCase, evaluate: QualityEvaluator): Promise<void> {
		const caseDir = join(this.runDir, digest(item.caseId));
		await mkdir(caseDir, { recursive: true, mode: 0o700 });
		for (let attempt = 1; attempt <= QUALITY_MAX_ATTEMPTS; attempt++) {
			const base = this.base(item, attempt);
			let outcome = await this.outcome(item, base);
			if (!outcome) {
				const previous = await read(`${base}.reservation.json`);
				if (previous !== undefined) {
					if (Date.now() < RESERVATION.parse(previous).expiresAt) return;
					await create(`${base}.outcome.json`, { state: "ERROR", reason: "UNKNOWN_COMPLETION" });
					return;
				}
				const reservation = { expiresAt: Date.now() + RESERVATION_MS };
				if (!await create(`${base}.reservation.json`, reservation)) return;
				outcome = await this.evaluateAttempt(item.input, attempt, evaluate);
				if (Date.now() >= reservation.expiresAt) outcome = { state: "ERROR", reason: "UNKNOWN_COMPLETION" };
				if (!await create(`${base}.outcome.json`, outcome)) return;
			}
			if (outcome.state !== "RETRY_WAIT") return;
			if (attempt === QUALITY_MAX_ATTEMPTS) throw new BenchmarkError("Invalid retry record at the attempt limit.");
			const remaining = outcome.dueAt - Date.now();
			// Long provider delays stay durable and can be resumed later.
			if (remaining > 60_000) return;
			if (remaining > 0) await delay(remaining);
		}
	}

	/** Runs one paid attempt and classifies only evaluator failures.
	 * @param input - Blinded evaluator input.
	 * @param attempt - Already reserved call number.
	 * @param evaluate - Shared worker evaluator.
	 * @returns The appropriate private attempt outcome.
	 */
	private async evaluateAttempt(input: BenchmarkCase["input"], attempt: number, evaluate: QualityEvaluator): Promise<StoredOutcome> {
		try {
			return { state: "COMPLETED", result: await evaluate(input) };
		} catch (error) {
			const { retryDelayMs, reason } = qualityFailure(error, attempt);
			const retryReason = QUALITY_RETRY_REASONS.find(code => code === reason);
			if (retryDelayMs !== null && retryReason) return { state: "RETRY_WAIT", reason: retryReason, dueAt: Date.now() + retryDelayMs };
			return { state: "ERROR", reason };
		}
	}

	/** Derives the unique base path of one reservation and its outcome.
	 * @param item - Frozen case.
	 * @param attempt - Reservation number.
	 * @returns Private attempt path without an extension.
	 */
	private base(item: BenchmarkCase, attempt: number): string {
		return join(this.runDir, digest(item.caseId), String(attempt));
	}

	/** Validates a captured result again against the frozen editor input.
	 * @param item - Frozen case used for evidence validation.
	 * @param base - Attempt record path.
	 * @returns Stored outcome if present.
	 */
	private async outcome(item: BenchmarkCase, base: string): Promise<StoredOutcome | undefined> {
		const value = await read(`${base}.outcome.json`);
		if (value === undefined) return undefined;
		if (!RESERVATION.safeParse(await read(`${base}.reservation.json`)).success) throw new BenchmarkError("Benchmark outcome has no valid reservation.");
		const outcome = OUTCOME.parse(value);
		if (outcome.state !== "COMPLETED") return outcome;
		try {
			const { summaryTotal, tldrTotal, outcome: verdict, ...evaluation } = outcome.result;
			const score = scoreQuality(validateQualityEvaluation(evaluation, item.input));
			if (score.summaryTotal !== summaryTotal || score.tldrTotal !== tldrTotal || score.outcome !== verdict) throw new Error();
			return { state: "COMPLETED", result: outcome.result as QualityResult };
		} catch {
			throw new BenchmarkError(`Invalid saved result for case ${item.caseId}.`);
		}
	}
}
