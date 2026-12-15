/** Configures OpenAI and returns schema-validated structured responses. */
import OpenAI from "openai";
import dotenv from "dotenv";
import path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), "../../../../../.env") });

export class InvalidOutputError extends Error {}

type OutputFailure = "MODEL_REFUSAL" | "MODEL_INCOMPLETE" | "MODEL_EMPTY";

/** Carries only a bounded provider outcome for safe diagnostics. */
export class ModelOutputError extends Error {
	/** Identifies an unusable response.
	 * @param code - Safe outcome category.
	 */
	constructor(readonly code: OutputFailure) {
		super(code);
	}
}

/** Request controls used only by the quality evaluator. */
export type StructuredRequestOptions = {
	timeout: number;
	maxRetries: number;
	classifyRefusalFirst: boolean;
	noTruncation: boolean;
	store: boolean;
};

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
	 * @param options - Optional request controls for quality evaluation.
	 * @returns The parsed response object.
	 */
	async prompt<T extends object>(prompt: string, input: string, schema: Record<string, unknown>, options?: StructuredRequestOptions): Promise<T> {
		if (!prompt.trim()) throw new Error("Prompt for prompt cannot be empty.");
		if (!input.trim()) throw new Error("Input for prompt cannot be empty.");

		const response = await this.responses.create({
			model: this.model,
			...(options && { truncation: options.noTruncation ? "disabled" : "auto", store: options.store }),
			input: [
				{ role: "system", content: prompt },
				{ role: "user", content: input },
			],
			text: {
				format: { type: "json_schema", name: "output_json", strict: true, schema },
			},
		}, options && { timeout: options.timeout, maxRetries: options.maxRetries });
		if (!options?.classifyRefusalFirst && response.status !== "completed") throw new ModelOutputError("MODEL_INCOMPLETE");
		if (response.output.some(item => item.type === "message" && item.content.some(part => part.type === "refusal"))) {
			throw new ModelOutputError("MODEL_REFUSAL");
		}
		if (response.status !== "completed") throw new ModelOutputError("MODEL_INCOMPLETE");
		if (!response.output_text?.trim()) throw new ModelOutputError("MODEL_EMPTY");
		try {
			const parsed: unknown = JSON.parse(response.output_text);
			if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new InvalidOutputError();
			return parsed as T;
		} catch (error) {
			if (error instanceof SyntaxError) throw new InvalidOutputError();
			throw error;
		}
	}
}

export { OpenAIClient };
