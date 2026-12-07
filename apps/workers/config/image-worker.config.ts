/** Validates image worker settings and centralizes the processing limits. */
import { isAbsolute } from "node:path";

export const IMAGE_LIMITS = {
	concurrency: 2,
	maxAttempts: 3,
	retryDelayMs: 30_000,
	leaseMs: 120_000,
	pollIntervalMs: 5_000,
	batchSize: 50,
	networkDeadlineMs: 30_000,
	maxBytes: 10 * 1024 * 1024,
	maxPixels: 16_000_000,
	maxRedirects: 3,
} as const;

export interface ImageWorkerConfig {
	autoFrom: Date;
	storageDir: string;
}

/** Loads the fixed activation cutoff and filesystem location.
 * @param env - Worker process environment.
 * @returns Validated image worker configuration.
 */
export function readImageWorkerConfig(env: NodeJS.ProcessEnv): ImageWorkerConfig {
	const cutoff = env.ARTICLE_IMAGES_AUTO_FROM ?? "";
	const autoFrom = new Date(cutoff);
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(cutoff) || !Number.isFinite(autoFrom.getTime())) {
		throw new Error("ARTICLE_IMAGES_AUTO_FROM must be an ISO 8601 UTC timestamp.");
	}
	const canonicalCutoff = cutoff.includes(".") ? cutoff : cutoff.replace(/Z$/, ".000Z");
	if (autoFrom.toISOString() !== canonicalCutoff) throw new Error("ARTICLE_IMAGES_AUTO_FROM is not a valid UTC date.");

	const storageDir = env.ARTICLE_IMAGES_STORAGE_DIR;
	if (!storageDir || !isAbsolute(storageDir)) throw new Error("ARTICLE_IMAGES_STORAGE_DIR must be an absolute path.");
	return { autoFrom, storageDir };
}
