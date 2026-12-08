/** Defines the prompt and response schema for article metadata extraction. */
import type { MetadataArticleDTO, ReadySummaryInputDto } from "@techblog/shared";
import { OpenAIClient } from "../lib/openai/openai.client.js";
import { META_DATA_EXTRACTING_PROMPT } from "../prompts/meta-data-extracting.prompt.js";
import { prepareSummaryInput } from "../../utils/helpers/prepare-summary-input.helper.js";

const OUTPUT_SCHEMA = {
	type: "object",
	additionalProperties: false,
	properties: {
		category: { type: "string" },
		subCategory: { type: "string" },
		class: { type: "string" },
		entities: {
			type: "array",
			items: { type: "string" },
		},
		products: {
			type: "array",
			items: { type: "string" },
		},
		event: { type: "string" },
		summary: { type: "string" },
		tldr: {
			type: "object",
			additionalProperties: false,
			properties: {
				headline: { type: "string" },
				context: { type: "string" },
				points: {
					type: "array",
					maxItems: 3,
					items: {
						type: "object",
						additionalProperties: false,
						properties: {
							label: { type: "string" },
							detail: { type: "string" },
						},
						required: ["label", "detail"],
					},
				},
			},
			required: ["headline", "context", "points"],
		},
	},
	required: [
		"category",
		"subCategory",
		"class",
		"entities",
		"products",
		"event",
		"summary",
		"tldr",
	],
};

class MetaDataExtractingAgent extends OpenAIClient {
	/** Reuses the existing metadata extraction model and provider client. */
	constructor() {
		super("gpt-4o-mini");
	}

	/** Extracts structured metadata from a standardized article.
	 * @param input - Ready verified body input; no replacement source is accepted.
	 * @returns The parsed article metadata.
	 */
	async extractMetaData(input: ReadySummaryInputDto): Promise<MetadataArticleDTO> {
		if (!input || input.status !== "ready" || input.source !== "body") throw new Error("Ready body input is required.");
		const verified = prepareSummaryInput({ title: input.title, link: input.link, body: input.text, bodySource: input.bodySource });
		if (verified.status !== "ready") throw new Error("Verified publisher body is required for generation.");

		const metadata = await this.prompt<MetadataArticleDTO>(
			META_DATA_EXTRACTING_PROMPT,
			JSON.stringify(verified),
			OUTPUT_SCHEMA,
		);
		const { headline, context, points } = metadata.tldr;
		if (headline && !context.trim() && points.length === 0) {
			// A headline-only result has no supporting facts to expand in the summary.
			return { ...metadata, summary: headline };
		}

		return metadata;
	}
}

export { MetaDataExtractingAgent };
