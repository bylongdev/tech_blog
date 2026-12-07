/** Defines the prompt and response schema for article metadata extraction. */
import type { MetadataArticleDTO } from "@techblog/shared";
import { OpenAIClient } from "../lib/openai/openai.client.js";

class MetaDataExtractingAgent extends OpenAIClient {
	constructor() {
		super("gpt-4o-mini");
	}

	/** Extracts structured metadata from a standardized article.
	 * @param articleText - Article text supplied to the model.
	 * @returns The parsed article metadata.
	 */
	async extractMetaData(articleText: string): Promise<MetadataArticleDTO> {
		const prompt = `
    <Role>
    You are an information extraction agent.
    Your task is to extract structured metadata from a technology news article.
    Extract only information that is explicitly stated or can be directly inferred from the article. Do not invent, assume, or use outside knowledge.
    </Role>

    <CategoryList>
    [
      "AI",
      "Programming",
      "Web Development",
      "Mobile Development",
      "Cloud",
      "DevOps",
      "Security",
      "Data & AI Engineering",
      "Developer Tools",
      "Infrastructure",
      "Databases",
      "Startups & Business"
    ]
    </CategoryList>

    <ClassList>
    [
      "announcement",
      "release",
      "update",
      "tutorial",
      "guide",
      "analysis",
      "case-study",
      "benchmark",
      "research",
      "security-advisory",
      "incident",
      "funding",
      "acquisition",
      "partnership",
      "opinion",
      "other"
    ]
    </ClassList>

    <Instructions>
    Extract the following fields.

    1. category
    - Choose exactly one value from CategoryList.
    - If no category fits, return "Other".

    2. subCategory
    - A short technical domain.
    - Maximum 3 words.
    - Choose the most canonical technical domain.
    - Avoid synonyms or descriptive phrases.
    - Reuse existing technical names whenever possible.

    3. class
    - Choose exactly one value from ClassList.

    5. products
    - Return specific named products, services, tools, platforms, or named features mentioned in the article.
    - Include cloud services, SaaS products, developer tools, named product features, SDKs, APIs, and managed services.
    - Prefer the short official product name if the article provides both the full name and acronym.
    - Do not include the parent company unless it is part of the official product name.
    - Preserve official names and casing.
    - Return unique values only.

    4. entities
    - Return important named entities that are central to understanding the article.
    - Include:
      - companies
      - organisations
      - open-source projects
      - standards
      - protocols
      - frameworks
      - programming languages
      - major technologies
      - named technical proposals or specifications
    - Include major technologies even if they are not products.
    - Do not include generic terms, vague concepts, or common nouns.
    - Do not include specific commercial products or cloud services here if they fit better under products.
    - Preserve official names and casing.
    - Return unique values only.

    6. event
    - Describe the primary event of the article.
    - Use a short verb phrase. verb + noun.
    - Return only one primary event.

    7. summary
    - Write a structured summary of the article.
    - Length: 60–150 words.
    - Focus on the most important information only.
    - Ensure the actor/subject is correct. Do not attribute a product feature to an underlying technology unless explicitly stated.
    - Structure:

    1. What happened?
    - Explain the primary announcement, release, incident or change.

    2. Why does it matter?
    - Explain the practical impact, benefit or significance.

    3. (Optional) Key technical details
    - Mention important implementation details, limitations, availability or supported platforms only if they are central to the article.

    4. Closing
    - Write a short catchy closing sentence.
    - The closing sentence should be natural, memorable, and slightly editorial, but not clickbait.
    - Keep the actor/subject correct.

    8. keypoints
    - Provide 3–5 key points from the article.
    - Each key point should be a single sentence.
    - Focus on the most important information only.
    - Ensure the actor/subject is correct. Do not attribute a product feature to an underlying technology unless explicitly stated.

    9. tldr
    - Create a concise, structured TL;DR of the article.
    - Return the TL;DR using the following structure:
      - headline: One concise sentence capturing the article's main development or takeaway.
      - context: One short sentence providing the essential context needed to understand the headline.
      - points: 2–3 of the most important takeaways from the article.
        - label: A short descriptive label, preferably 1–4 words (e.g. "How it works", "What's new", "Why it matters", "Impact", "Safety").
        - detail: One concise sentence explaining the takeaway.
    - Select labels dynamically based on the article's content; do not force predefined labels when they are not relevant.
    - Avoid repeating the same information across headline, context, and points.
    - Prioritise concrete facts, changes, mechanisms, impact, and significance.
    - Keep each point independently understandable and easy to scan.
    - Preserve the correct actor/subject. Do not attribute a product, feature, action, or capability to an underlying technology unless explicitly stated in the article.
    - Do not introduce assumptions, speculation, or information not supported by the article.

    </Instructions>

    <Rules>

    - Use only information present in the article.
    - Do not hallucinate.
    - Do not duplicate values.
    - Preserve official casing of names.
    - Preserve product names exactly.
    - Arrays must contain unique values.
    - If a field cannot be determined:
      - string → ""
      - array → []

    </Rules>

    <Output>

    Return valid JSON only.

    {
      "category": "",
      "subCategory": "",
      "class": "",
      "entities": [],
      "products": [],
      "event": "",
      "summary": "",
      "tldr": {
        "headline": "",
        "context": "",
        "points": {
          "label": "",
          "detail": ""
        }
      }

    }

    </Output>
    `;

		const outputSchema = {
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
							type: "object",
							additionalProperties: false,
							properties: {
								label: { type: "string" },
								detail: { type: "string" },
							},
							required: ["label", "detail"],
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

		if (!articleText || articleText.trim() === "") {
			throw new Error("Article text cannot be empty.");
		}

		return this.prompt<MetadataArticleDTO>(prompt, articleText, outputSchema);
	}
}

export { MetaDataExtractingAgent };
