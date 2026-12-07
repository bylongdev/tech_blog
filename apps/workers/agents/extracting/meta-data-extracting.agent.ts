/** Defines the prompt and response schema for article metadata extraction. */
import type { MetadataArticleDTO } from "@techblog/shared";
import { OpenAIClient } from "../lib/openai/openai.client.js";
import { META_DATA_EXTRACTING_PROMPT } from "../lib/prompts/meta-data-extracting.prompt.js";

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
	constructor() {
		super("gpt-4o-mini");
	}

	/** Extracts structured metadata from a standardized article.
	 * @param articleText - Article text supplied to the model.
	 * @returns The parsed article metadata.
	 */
	async extractMetaData(articleText: string): Promise<MetadataArticleDTO> {
		if (!articleText || articleText.trim() === "") {
			throw new Error("Article text cannot be empty.");
		}

		const metadata = await this.prompt<MetadataArticleDTO>(
			META_DATA_EXTRACTING_PROMPT,
			articleText,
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
