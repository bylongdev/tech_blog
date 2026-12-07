/** Configures OpenAI and returns schema-validated structured responses. */
import OpenAI from "openai";
import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), "../../../../../.env") });

class OpenAIClient extends OpenAI {
	private readonly model: string;

	/** Configures the SDK with the environment's OpenAI credentials.
	 * @param model - Optional override for the default model.
	 */
	constructor(model?: string) {
		const apiKey = process.env.OPENAI_API_KEY;
		if (!apiKey) throw new Error("OPENAI_API_KEY is not defined in the environment variables.");
		super({ apiKey });
		this.model = model || process.env.OPENAI_DEFAULT_MODEL || "gpt-4";
	}

	/** Requests a JSON object using the supplied schema.
	 * @param prompt - Instructions for the model.
	 * @param input - Article text supplied to the model.
	 * @param schema - JSON Schema that describes the expected response object.
	 * @returns The parsed response object.
	 */
	async prompt<T extends object>(prompt: string, input: string, schema: Record<string, unknown>): Promise<T> {
		if (!prompt.trim()) throw new Error("Prompt for prompt cannot be empty.");
		if (!input.trim()) throw new Error("Input for prompt cannot be empty.");

		const response = await this.responses.parse({
			model: this.model,
			input: [
				{ role: "system", content: prompt },
				{ role: "user", content: input },
			],
			text: {
				format: { type: "json_schema", name: "output_json", strict: true, schema },
			},
		});
		const output = response.output_parsed;
		if (!output || typeof output !== "object" || Array.isArray(output)) {
			throw new Error("No structured object returned from OpenAI.");
		}
		return output as T;
	}
}

export { OpenAIClient };
