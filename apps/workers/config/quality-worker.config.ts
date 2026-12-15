/** Validates AI mode and credentials before any AI consumers or operator calls start. */

/** Blocks legacy quality operations independently of generation and embedding.
 * @returns Never returns during the schema-only rollout.
 */
export function requireQualityAssessment(): void {
	throw new Error("QUALITY_ASSESSMENT_PAUSED");
}

/** Reads the worker's AI mode from the environment.
 * @returns Whether AI work is enabled.
 */
export function qualityAiEnabled(): boolean {
	const setting = process.env.WORKER_AI_ENABLED ?? "true";
	if (setting === "true") return true;
	if (setting === "false") return false;
	throw new Error("WORKER_AI_ENABLED must be true or false.");
}

/** Requires AI mode and provider credentials.
 * @returns No value.
 */
export function requireQualityAi(): void {
	if (!qualityAiEnabled()) throw new Error("WORKER_AI_DISABLED");
	if (!process.env.OPENAI_API_KEY?.trim()) throw new Error("OPENAI_API_KEY_REQUIRED");
}
