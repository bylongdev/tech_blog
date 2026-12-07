/** Stores validated originals on the private volume and handles interrupted file publication. */
import { link, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { IMAGE_LIMITS } from "../../config/image-worker.config.js";
import { InvalidImageError, validateImage, type ImageMetadata } from "./image-validation.service.js";

export interface ImageLocation {
	rawArticleId: string;
	id: string;
}

export interface StoredImageMetadata extends ImageMetadata {
	storageKey: string;
}

/** Extracts a filesystem error code without logging paths or contents.
 * @param error - Error returned by a file operation.
 * @returns The operating system error code when available.
 */
export function fileErrorCode(error: unknown): string | undefined {
	return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
		? error.code
		: undefined;
}

export class ImageStorageService {
	/** Binds image files to the worker's private volume.
	 * @param root - Absolute image storage directory.
	 */
	constructor(private readonly root: string) {}

	/** Creates the configured volume root if needed.
	 * @returns A promise for directory setup.
	 */
	async setup(): Promise<void> {
		await mkdir(this.root, { recursive: true });
	}

	/** Computes the stable relative key without using any part of the publisher URL.
	 * @param image - Database article and image IDs.
	 * @returns The relative path of the final image.
	 */
	storageKey(image: ImageLocation): string {
		if (![image.rawArticleId, image.id].every((id) => /^[\w-]+$/.test(id))) throw new Error("Invalid image storage identifiers.");
		return `articles/${image.rawArticleId}/${image.id}`;
	}

	/** Stages validated bytes on the same volume as the canonical file.
	 * @param image - Image location IDs.
	 * @param token - Current database claim identifier.
	 * @param bytes - Validated original bytes.
	 * @returns A promise for the exclusive staging write.
	 */
	async stage(image: ImageLocation, token: string, bytes: Buffer): Promise<void> {
		const file = this.stagingPath(image, token);
		await mkdir(dirname(file), { recursive: true });
		await writeFile(file, bytes, { flag: "wx", mode: 0o600 });
	}

	/** Publishes an immutable canonical file without replacing an existing file.
	 * @param image - Image location IDs.
	 * @param token - Current database claim identifier.
	 * @returns A promise for publication on the same volume.
	 */
	async publish(image: ImageLocation, token: string): Promise<void> {
		await link(this.stagingPath(image, token), join(this.root, this.storageKey(image)));
	}

	/** Reads and validates a canonical file left behind by an interrupted commit.
	 * @param image - Image location IDs.
	 * @returns File metadata, or null if the file does not exist.
	 */
	async inspect(image: ImageLocation): Promise<StoredImageMetadata | null> {
		const storageKey = this.storageKey(image);
		const path = join(this.root, storageKey);
		try {
			const stats = await stat(path);
			if (!stats.isFile() || stats.size > IMAGE_LIMITS.maxBytes) throw new InvalidImageError("invalid_canonical_file");
			return { storageKey, ...await validateImage(await readFile(path)) };
		} catch (error) {
			if (fileErrorCode(error) === "ENOENT") return null;
			throw error;
		}
	}

	/** Removes only the staging file owned by the supplied claim.
	 * @param image - Image location IDs.
	 * @param token - Claim that created the staging file.
	 * @returns A promise for staging file cleanup.
	 */
	async removeStage(image: ImageLocation, token: string): Promise<void> {
		await rm(this.stagingPath(image, token), { force: true });
	}

	/** Builds an attempt-specific path within the canonical directory.
	 * @param image - Image location IDs.
	 * @param token - Claim that owns the temporary file.
	 * @returns Absolute staging path inside the volume.
	 */
	private stagingPath(image: ImageLocation, token: string): string {
		if (!/^[\w-]+$/.test(token)) throw new Error("Invalid image claim token.");
		return join(this.root, `${this.storageKey(image)}.partial-${token}`);
	}
}
