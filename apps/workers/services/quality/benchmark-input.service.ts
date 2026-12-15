/** Validates and freezes private benchmark evidence before inference. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { ARTICLE_CLASSES, QUALITY_OUTCOMES, QUALITY_RUBRIC, type QualityInput } from "@techblog/shared";
import { isUsableGeneratedPair } from "../../agents/extracting/generation-result.validator.js";
import { prepareSummaryInput } from "../../utils/helpers/prepare-summary-input.helper.js";

export const BENCHMARK_ID = z.string().regex(/^[a-zA-Z0-9][\w-]{0,79}$/);
export const BENCHMARK_DIGEST = z.string().regex(/^[0-9a-f]{64}$/);
const text = z.string().refine(value => !!value.trim());
const POINT = z.strictObject({ label: text, detail: text });
const CASE = z.strictObject({
	caseId: BENCHMARK_ID, sourceId: BENCHMARK_ID, title: text, link: text,
	bodySource: z.enum(["RSS_CONTENT_ENCODED", "ATOM_CONTENT"]), body: text, summary: text,
	tldr: z.strictObject({ headline: text, context: z.string(), points: z.array(POINT).max(3) }),
	sourceLanguage: z.string().regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/),
	articleType: z.enum(ARTICLE_CLASSES),
});
const DEFECT = z.strictObject({
	defectId: BENCHMARK_ID,
	field: z.string().regex(/^(summary|tldr(?:\.(?:headline|context|points\.[0-2]\.(?:label|detail)))?)$/),
	claim: text, evidence: text,
});
const LABEL = z.strictObject({
	caseId: BENCHMARK_ID, outcome: z.enum(QUALITY_OUTCOMES), borderline: z.boolean(), defects: z.array(DEFECT),
});
const CALIBRATION = z.strictObject({ sourceId: BENCHMARK_ID, bodyHash: BENCHMARK_DIGEST });

export type BenchmarkLabel = z.infer<typeof LABEL>;
export type BenchmarkCase = { caseId: string; input: QualityInput };
export type BenchmarkIdentity = { cases: string; labels: string; calibration: string; model: string; rubric: string };
export type BenchmarkInput = { cases: BenchmarkCase[]; labels: BenchmarkLabel[]; identity: BenchmarkIdentity };

export class BenchmarkError extends Error {}

/** Fingerprints the exact UTF-8 evidence or private result representation.
 * @param value - Text or bytes.
 * @returns Lowercase SHA-256 digest.
 */
export function digest(value: string | Buffer): string {
	return createHash("sha256").update(value).digest("hex");
}

/** Hashes a body using the calibration normalization rule.
 * @param body - Verified publisher body.
 * @returns Digest of normalized whitespace.
 */
export function benchmarkBodyHash(body: string): string {
	return digest(body.replace(/\s+/g, " ").trim());
}

/** Reads and validates private JSON Lines without exposing its contents in errors.
 * @param dir - Private input directory.
 * @param name - Contract filename.
 * @param schema - Strict row validator.
 * @param allowMissing - Whether an absent evidence file means no decisions yet.
 * @returns Parsed data and an exact file digest.
 */
export async function readBenchmarkFile<T>(dir: string, name: string, schema: z.ZodType<T>, allowMissing = false): Promise<{ rows: T[]; hash: string }> {
	let raw: Buffer;
	try { raw = await readFile(join(dir, name)); }
	catch (error) {
		if (allowMissing && error instanceof Error && "code" in error && error.code === "ENOENT") {
			return { rows: [], hash: digest("") };
		}
		throw new BenchmarkError("Unable to read " + name + ".");
	}
	const rows = raw.toString("utf8").split(/\r?\n/).filter(line => line.trim());
	try {
		return { rows: rows.map(line => schema.parse(JSON.parse(line))), hash: digest(raw) };
	} catch {
		throw new BenchmarkError(`Invalid row in ${name}.`);
	}
}

/** Loads the held-out set, checks coverage and creates its frozen identity.
 * @param dir - Private benchmark directory.
 * @returns Blinded cases, reference labels and their digests.
 */
export async function loadBenchmark(dir: string): Promise<BenchmarkInput> {
	const [cases, labels, calibration] = await Promise.all([
		readBenchmarkFile(dir, "cases.jsonl", CASE),
		readBenchmarkFile(dir, "labels.jsonl", LABEL),
		readBenchmarkFile(dir, "calibration.jsonl", CALIBRATION),
	]);
	const calibrationIds = new Set(calibration.rows.map(row => row.sourceId));
	const calibrationHashes = new Set(calibration.rows.map(row => row.bodyHash));
	if (calibrationIds.size === 0 || calibrationIds.size !== calibration.rows.length) {
		throw new BenchmarkError("Calibration sources must be present and unique.");
	}
	const caseIds = new Set(cases.rows.map(row => row.caseId));
	const byLabel = new Map(labels.rows.map(row => [row.caseId, row]));
	if (cases.rows.length !== 40 || caseIds.size !== 40 || labels.rows.length !== 40 || byLabel.size !== 40
		|| [...caseIds].some(id => !byLabel.has(id))) throw new BenchmarkError("Expected 40 unique cases with one label each.");
	const distribution = QUALITY_OUTCOMES.map(outcome => labels.rows.filter(label => label.outcome === outcome).length);
	if (distribution.join(",") !== "20,10,10" || !labels.rows.some(label => label.borderline)) {
		throw new BenchmarkError("Reference outcome split or borderline coverage is invalid.");
	}

	const defects = new Set<string>();
	const defectCases = new Set<string>();
	const formats = new Set<string>();
	const pairs = new Set<string>();
	const languages = new Set<string>();
	const lengths = new Set<string>();
	let shortPass = false;
	const blinded = cases.rows.map(row => {
		if (calibrationIds.has(row.sourceId) || calibrationHashes.has(benchmarkBodyHash(row.body))) {
			throw new BenchmarkError(`Calibration overlap for case ${row.caseId}.`);
		}
		let verified: ReturnType<typeof prepareSummaryInput> | undefined;
		try { verified = prepareSummaryInput(row); } catch { /* Report only the case ID. */ }
		if (verified?.status !== "ready" || !isUsableGeneratedPair(row)) throw new BenchmarkError(`Unusable input for case ${row.caseId}.`);
		const { caseId, title, body, summary, tldr } = row;
		const input = { title, body, summary, tldr };
		const pairHash = digest(JSON.stringify({ title, body: benchmarkBodyHash(body), summary, tldr }));
		if (pairs.has(pairHash)) throw new BenchmarkError("Benchmark pairs must be distinct.");
		pairs.add(pairHash);
		const words = body.trim().split(/\s+/).length;
		const length = words <= 100 ? "short" : words <= 500 ? "medium" : "long";
		lengths.add(length);
		languages.add(row.sourceLanguage.split("-")[0].toLowerCase());
		const label = byLabel.get(caseId)!;
		if (length === "short" && label.outcome === "PASSED") shortPass = true;
		for (const defect of label.defects) {
			const point = /^tldr\.points\.([0-2])\./.exec(defect.field);
			if (label.outcome !== "FAILED" || defects.has(defect.defectId)
				|| (point && Number(point[1]) >= tldr.points.length)) throw new BenchmarkError(`Invalid defect annotation for case ${caseId}.`);
			defects.add(defect.defectId);
			defectCases.add(caseId);
			formats.add(defect.field.split(".")[0]);
		}
		return { caseId, input };
	});
	if (defects.size < 20 || defectCases.size < 2 || formats.size !== 2 || languages.size < 2 || lengths.size < 2
		|| new Set(cases.rows.map(row => row.articleType)).size < 2 || !shortPass) {
		throw new BenchmarkError("Benchmark lacks required factual defects or source variety.");
	}
	return {
		cases: blinded, labels: labels.rows,
		identity: { cases: cases.hash, labels: labels.hash, calibration: calibration.hash, model: QUALITY_RUBRIC.model, rubric: QUALITY_RUBRIC.version },
	};
}
