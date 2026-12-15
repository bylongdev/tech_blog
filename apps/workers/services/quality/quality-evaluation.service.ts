/** Provides one shared evaluation path and failure policy for operations and benchmarking. */
import {
	QUALITY_RETRY_REASONS, type QualityErrorReason, type QualityInput, type QualityResult,
} from "@techblog/shared";
import { QualityAssessmentAgent } from "../../agents/quality/quality-assessment.agent.js";
import { QualityFormatError } from "../../agents/quality/quality-result.validator.js";
import { ModelOutputError, OpenAIClient } from "../../agents/lib/openai/openai.client.js";
import { scoreQuality } from "./quality-scoring.service.js";

export const QUALITY_MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [5_000, 30_000];
export type QualityEvaluator = (input: QualityInput) => Promise<QualityResult>;

/** Wires the shared agent and deterministic scoring for one call per invocation.
 * @param agent - The pinned provider agent or controlled equivalent.
 * @returns An evaluator for the current quality rubric.
 */
export function qualityEvaluator(agent = new QualityAssessmentAgent()): QualityEvaluator {
	return async input => scoreQuality(await agent.evaluate(input));
}

/** Maps a provider or validation failure without returning its raw diagnostic.
 * @param error - Failure from one evaluator call.
 * @param attempt - Durably reserved attempt number.
 * @returns Bounded reason and, if eligible, a retry delay in milliseconds.
 */
export function qualityFailure(error: unknown, attempt: number): { reason: QualityErrorReason; retryDelayMs: number | null } {
	let reason: QualityErrorReason = "PERMANENT_REQUEST";
	if (error instanceof QualityFormatError) reason = "INVALID_FORMAT";
	else if (error instanceof ModelOutputError) reason = "REFUSAL";
	else if (error instanceof OpenAIClient.APIConnectionTimeoutError) reason = "TIMEOUT";
	else if (error instanceof OpenAIClient.APIConnectionError) reason = "TRANSPORT";
	else if (error instanceof OpenAIClient.APIError) {
		if (error.code === "context_length_exceeded" || error.status === 413) reason = "INPUT_TOO_LONG";
		else if (error.status === 429 && error.code !== "insufficient_quota") reason = "RATE_LIMIT";
		else if (error.status === 408) reason = "TIMEOUT";
		else if (error.status !== undefined && error.status >= 500) reason = "SERVER";
	}

	const delay = RETRY_DELAYS_MS[attempt - 1];
	if (delay === undefined || !QUALITY_RETRY_REASONS.some(code => code === reason)) return { reason, retryDelayMs: null };
	const headers = error instanceof OpenAIClient.APIError ? error.headers : undefined;
	const milliseconds = headers?.get("retry-after-ms");
	const seconds = headers?.get("retry-after");
	const providerDelay = milliseconds !== null && milliseconds !== undefined ? Number(milliseconds)
		: seconds != null && Number.isFinite(Number(seconds)) ? Number(seconds) * 1000
			: seconds ? Date.parse(seconds) - Date.now() : 0;
	return { reason, retryDelayMs: Math.ceil(Math.max(delay, Number.isFinite(providerDelay) ? providerDelay : 0)) };
}
