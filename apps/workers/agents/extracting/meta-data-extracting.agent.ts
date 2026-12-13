/** Defines the prompt and response schema for article metadata extraction. */
import { ARTICLE_CATEGORIES, ARTICLE_CLASSES, type GenerationResultDto, type ReadySummaryInputDto } from "@techblog/shared";
import { InvalidOutputError, OpenAIClient } from "../lib/openai/openai.client.js";
import { META_DATA_EXTRACTING_PROMPT } from "../prompts/meta-data-extracting.prompt.js";
import { prepareSummaryInput } from "../../utils/helpers/prepare-summary-input.helper.js";

import { GenerationFormatError, InputTooLongError, validateGeneration } from "./generation-result.validator.js";

/** Creates a closed schema with no omitted keys.
 * @param properties - Contract fields.
 * @returns Strict object schema.
 */
function object(properties: Record<string, unknown>): Record<string, unknown> {
	return { type: "object", properties, additionalProperties: false, required: Object.keys(properties) };
}
const TEXT = { type: "string" };
const OPTIONAL = { type: ["string", "null"] };
const NAMES = { type: "array", items: TEXT };
const OUTPUT_SCHEMA = object({ result: { anyOf: [
	object({
		status: { ...TEXT, enum: ["generated"] },
		metadata: object({
			category: { ...TEXT, enum: ARTICLE_CATEGORIES }, class: { ...TEXT, enum: ARTICLE_CLASSES },
			subCategory: OPTIONAL, event: OPTIONAL, entities: NAMES, products: NAMES,
		}),
		summary: TEXT,
		tldr: object({ headline: TEXT, context: TEXT,
			points: { type: "array", maxItems: 3, items: object({ label: TEXT, detail: TEXT }) },
		}),
	}),
	object({ status: { ...TEXT, enum: ["not_summarizable"] }, reason: { ...TEXT, enum: ["INSUFFICIENT_INFORMATION"] } }),
] } });

class MetaDataExtractingAgent extends OpenAIClient {
	/** Reuses the existing metadata extraction model and provider client. */
	constructor() {
		super("gpt-4o-mini");
	}

	/** Extracts structured metadata from a standardized article.
	 * @param input - Ready verified body input; no replacement source is accepted.
	 * @returns The parsed article metadata.
	 */
	async extractMetaData(input: ReadySummaryInputDto): Promise<GenerationResultDto> {
		if (!input || input.status !== "ready" || input.source !== "body") throw new Error("Ready body input is required.");
		const verified = prepareSummaryInput({ title: input.title, link: input.link, body: input.text, bodySource: input.bodySource });
		if (verified.status !== "ready") throw new Error("Verified publisher body is required for generation.");

		try {
			return validateGeneration(await this.prompt(META_DATA_EXTRACTING_PROMPT, JSON.stringify(verified), OUTPUT_SCHEMA));
		} catch (error) {
			if (error instanceof InvalidOutputError) throw new GenerationFormatError();
			if (error instanceof OpenAIClient.APIError && error.code === "context_length_exceeded") throw new InputTooLongError();
			throw error;
		}
	}
}

export { MetaDataExtractingAgent };
