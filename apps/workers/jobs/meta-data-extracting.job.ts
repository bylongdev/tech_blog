/** Runs combined generation with a durable budget for malformed responses only. */
import { ModelOutputError, OpenAIClient } from "../agents/lib/openai/openai.client.js";
import { LeaseLostError, MetaDataExtractingService } from "../services/extracting/meta-data-extracting.service.js";
import { GenerationFormatError, InputTooLongError } from "../agents/extracting/generation-result.validator.js";
import { prepareSummaryInput } from "../utils/helpers/prepare-summary-input.helper.js";
import type { GenerationResultDto } from "@techblog/shared";
import { QualityAssessmentService } from "@techblog/database/src/services/quality-assessment.service.js";
import { qualityQueue } from "../queues/quality.queue.js";
import { prepareQuality } from "./assess-quality.job.js";

/** Maps failures to safe codes without exposing provider or database messages.
 * @param error - Failure encountered during extraction.
 * @returns A bounded diagnostic code.
 */
function failureReason(error: unknown): string {
	if (error instanceof ModelOutputError) return error.code;
	if (error instanceof OpenAIClient.APIConnectionError) return "MODEL_TRANSPORT";
	if (error instanceof OpenAIClient.APIError) return "MODEL_REQUEST";
	if (error instanceof LeaseLostError) return "LEASE_LOST";
	if (error instanceof InputTooLongError) return "INPUT_TOO_LONG";
	if (error instanceof GenerationFormatError) return "FORMAT_FAILED";
	return "OPERATION_FAILED";
}

export class MetaDataExtractingJob extends MetaDataExtractingService {
	/** Registers quality only after the generated pair has committed.
	 * @param candidateId - Candidate whose current pair may need quality registration.
	 * @returns Completion of the handoff attempt.
	 */
	protected async registerQuality(candidateId: string): Promise<void> {
		const row = await new QualityAssessmentService().register(candidateId, "AUTO", prepareQuality);
		try {
			await qualityQueue.publishRegistered(row);
		} catch {
			console.warn("Quality assessment publication failed for candidate %s. Recovery will retry.", candidateId);
		}
	}
	/** Handles one delivery, preserving committed outcomes on repeats.
	 * @param candidateId - Existing candidate identity.
	 * @returns Completion after persistence or skip.
	 */
	async extract(candidateId: string): Promise<void> {
		if (typeof candidateId !== "string" || !/^[\w-]+$/.test(candidateId)) throw new Error("Invalid candidate ID.");
		let stage = "claim";
		let context = `candidate=${candidateId}`;
		try {
			const claim = await this.sources.claim(candidateId);
			if (!claim) return;
			try {
				while (true) {
					stage = "source-read";
					const { rawArticle: article } = await this.sources.getForCandidate(candidateId);
					context = `candidate=${candidateId} article=${article.id} source=${article.sourceId}`;
					const input = prepareSummaryInput({ title: article.title, link: article.link, body: article.content, bodySource: article.bodySource });
					if (input.status === "rejected") {
						stage = "rejection-write";
						if (await this.sources.change(claim, input)) console.warn(`Rejected ${context} reason=${input.reason}`);
						else console.warn(`Skipped ${context} stage=${stage} reason=LEASE_LOST`);
						return;
					}
					stage = "model";
					let result: GenerationResultDto;
					try {
						result = await this.generate(claim, input);
					} catch (error) {
						if (!(error instanceof GenerationFormatError || error instanceof InputTooLongError)) throw error;
						const overflow = error instanceof InputTooLongError;
						stage = "failure-write";
						if (!await this.sources.change(claim, { status: overflow ? "overflow" : "format" })) {
							console.warn(`Skipped ${context} stage=${stage} reason=LEASE_LOST`);
							return;
						}
						if (!overflow && ++claim.count < 3) {
							console.warn(`Invalid format ${context} failures=${claim.count}`);
							continue;
						}
						stage = overflow ? "INPUT_TOO_LONG" : "FORMAT_FAILED attempts=3";
						throw error;
					}
					stage = "output-write";
					if (await this.sources.change(claim, result)) {
						console.log("Generation %s outcome=%s", context, result.status);
						if (result.status === "generated") {
							try { await this.registerQuality(candidateId); }
							catch { console.warn("Quality registration failed for candidate %s. Recovery will retry.", candidateId); }
						}
					} else {
						console.warn("Skipped %s stage=%s reason=LEASE_LOST", context, stage);
					}
					return;
				}
			} finally {
				await this.sources.change(claim, { status: "release" });
			}
		} catch (error) {
			const message = `Generation failed ${context} stage=${stage} reason=${failureReason(error)}`;
			console.error(message);
			throw new Error(message);
		}
	}
}

export const metaDataExtractingJob = new MetaDataExtractingJob();
