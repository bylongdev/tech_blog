/** Computes deterministic scores and editorial outcomes using the pinned rubric. */
import {
	QUALITY_HARD_CODES, QUALITY_RUBRIC, type QualityFindingCode, type QualityLanguageStatus, type QualityOutcome,
	type QualityResult, type QualityScores, type RawQualityEvaluation,
} from "@techblog/shared";
import { QualityFormatError } from "../../agents/quality/quality-result.validator.js";

const DIMENSIONS = Object.keys(QUALITY_RUBRIC.weights) as (keyof QualityScores)[];
const HARD_CODES = new Set<QualityFindingCode>(QUALITY_HARD_CODES);

/** Applies the rubric to integer totals in hundredths.
 * @param summary - Summary total.
 * @param tldr - TL;DR total.
 * @param hasHardFailure - Whether a validated finding overrides both scores.
 * @param language - Validated source-language decision.
 * @returns The one editorial outcome for the pair.
 */
export function qualityOutcome(summary: number, tldr: number, hasHardFailure: boolean, language: QualityLanguageStatus): QualityOutcome {
	const lowest = Math.min(summary, tldr);
	if (hasHardFailure || lowest < QUALITY_RUBRIC.reviewMinimum) return "FAILED";
	if (language === "INDETERMINATE" || lowest < QUALITY_RUBRIC.passMinimum) return "NEEDS_REVIEW";
	return "PASSED";
}

/** Computes an exact score and requires grounded findings for deficient texts.
 * @param evaluation - Locally validated evaluator response.
 * @returns Both weighted totals and the one editorial outcome.
 * @throws When a below-threshold text has no applicable finding.
 */
export function scoreQuality(evaluation: RawQualityEvaluation): QualityResult {
	const totals = ([ "summary", "tldr" ] as const).map(target => {
		const scores = evaluation[target];
		const total = DIMENSIONS.reduce((sum, key) => sum + scores[key] * QUALITY_RUBRIC.weights[key], 0);
		if (total < QUALITY_RUBRIC.passMinimum && !evaluation.findings.some(finding =>
			finding.code !== "LANGUAGE_UNCERTAIN" && (finding.target === target || finding.target === "pair"))) {
			throw new QualityFormatError();
		}
		return total;
	});
	const [summaryTotal, tldrTotal] = totals;
	const hasHardFailure = evaluation.findings.some(finding => HARD_CODES.has(finding.code));
	const outcome = qualityOutcome(summaryTotal, tldrTotal, hasHardFailure, evaluation.languageStatus);
	const blocksPass = evaluation.findings.some(finding =>
		finding.code === "FACTUAL_UNCERTAINTY" || finding.code === "ESSENTIAL_COVERAGE_MISSING");
	return { ...evaluation, summaryTotal, tldrTotal, outcome: outcome === "PASSED" && blocksPass ? "NEEDS_REVIEW" : outcome };
}
