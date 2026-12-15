/** Reserves, evaluates and persists quality without regenerating or approving content. */
import type { QualityInput, QualitySkipReason } from "@techblog/shared";
import { QualityAssessmentService, type QualityCandidate } from "@techblog/database/src/services/quality-assessment.service.js";
import { isUsableGeneratedPair } from "../agents/extracting/generation-result.validator.js";
import { prepareSummaryInput } from "../utils/helpers/prepare-summary-input.helper.js";
import { qualityEvaluator, qualityFailure, type QualityEvaluator } from "../services/quality/quality-evaluation.service.js";
import { qualityQueue } from "../queues/quality.queue.js";
import { qualityAiEnabled, requireQualityAssessment } from "../config/quality-worker.config.js";

const INELIGIBLE = new Set(["FORMAT_FAILED", "INPUT_TOO_LONG", "NOT_SUMMARIZABLE", "REJECTED"]);

/** Applies the same evidence and pair rules used by generation before reserving inference.
 * @param candidate - Locked current snapshot.
 * @returns Verified input or a bounded skip reason.
 */
export function prepareQuality(candidate: QualityCandidate): QualityInput | QualitySkipReason {
	if (INELIGIBLE.has(candidate.status)) return "TERMINAL_GENERATION";
	const { rawArticle, summary, tldr } = candidate;
	let input: ReturnType<typeof prepareSummaryInput>;
	try {
		input = prepareSummaryInput({ title: rawArticle.title, link: rawArticle.link, body: rawArticle.content, bodySource: rawArticle.bodySource });
	} catch {
		return "MISSING_EVIDENCE";
	}
	if (input.status !== "ready") return "MISSING_EVIDENCE";
	const pair = { summary, tldr };
	if (!isUsableGeneratedPair(pair)) return "UNUSABLE_PAIR";
	return { title: input.title, body: input.text, summary: pair.summary, tldr: pair.tldr };
}

export class AssessQualityJob {
	/** Wires the attempt store, single-call evaluator and optional fast retry delivery.
	 * @param store - Quality persistence service.
	 * @param evaluate - Evaluation pipeline or controlled substitute.
	 * @param queue - Retry producer.
	 */
	constructor(
		private readonly store = new QualityAssessmentService(),
		private evaluate?: QualityEvaluator,
		private readonly queue: Pick<typeof qualityQueue, "publish"> = qualityQueue,
	) {}

	/** Handles one ID-only quality delivery.
	 * @param id - Stored assessment ID.
	 * @returns Completion of one reservation, or a duplicate or stale skip.
	 */
	async run(id: string): Promise<void> {
		// Offline checks inject both the recording evaluator and a simulated queue.
		if (!this.evaluate || this.queue === qualityQueue) requireQualityAssessment();
		if (!qualityAiEnabled()) return;
		this.evaluate ??= qualityEvaluator();
		let stage = "reserve";
		let context = `assessment=${id}`;
		try {
			const claim = await this.store.reserve(id, prepareQuality);
			if (!claim) return;
			context += ` candidate=${claim.candidateId} attempt=${claim.attempt}`;

			stage = "evaluate";
			const change = await this.evaluate(claim.input)
				.then(result => ({ result }), error => qualityFailure(error, claim.attempt));

			stage = "save";
			if (!await this.store.finish(claim, change)) {
				console.warn(`Quality ${context} stage=${stage} reason=OWNERSHIP_LOST`);
				return;
			}
			if ("result" in change) {
				console.log(`Quality ${context} outcome=${change.result.outcome}`);
				return;
			}
			console.warn(`Quality ${context} stage=evaluate reason=${change.reason}`);
			if (change.retryDelayMs === null) return;
			stage = "retry-dispatch";
			await this.queue.publish({ id, attempts: claim.attempt, nextAttemptAt: null }, change.retryDelayMs);
		} catch {
			// Database recovery owns any unresolved work. BullMQ has no inference retry.
			console.error(`Quality ${context} stage=${stage} reason=OPERATION_FAILED`);
		}
	}
}
