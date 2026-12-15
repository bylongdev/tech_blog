/** Makes the joint quality request and bounds provider failures to safe categories. */
import { QUALITY_RUBRIC, type QualityInput, type RawQualityEvaluation } from "@techblog/shared";
import { InvalidOutputError, ModelOutputError, OpenAIClient, type StructuredRequestOptions } from "../lib/openai/openai.client.js";
import { QUALITY_ASSESSMENT_PROMPT } from "../prompts/quality-assessment.prompt.js";
import { QualityFormatError, qualityOutputSchema, validateProviderQualityEvaluation } from "./quality-result.validator.js";
import { qualitySource } from "./quality-source-passages.js";

type Client = {
	prompt(instructions: string, input: string, schema: Record<string, unknown>, options: StructuredRequestOptions): Promise<unknown>;
};

export class QualityAssessmentAgent {
	/** Supplies one structured provider client to the pinned evaluator.
	 * @param client - Existing OpenAI client or controlled equivalent.
	 */
	constructor(private readonly client: Client = new OpenAIClient(QUALITY_RUBRIC.model)) {}

	/** Sends the title, verified body and pair once using structured output.
	 * @param input - Verified evidence and complete generated pair.
	 * @returns Validated scorecards and evidence.
	 */
	async evaluate(input: QualityInput): Promise<RawQualityEvaluation> {
		const { title, summary, tldr } = input;
		const source = qualitySource(input);
		try {
			const output = await this.client.prompt(QUALITY_ASSESSMENT_PROMPT, JSON.stringify({ title, body: source.body, summary, tldr }),
				qualityOutputSchema(input, source.references.length - 1),
				{ timeout: 60_000, maxRetries: 0, classifyRefusalFirst: true, noTruncation: true, store: false });
			return validateProviderQualityEvaluation(output, input, source.references);
		} catch (error) {
			if (error instanceof InvalidOutputError || (error instanceof ModelOutputError && error.code !== "MODEL_REFUSAL")) {
				throw new QualityFormatError();
			}
			throw error;
		}
	}
}
