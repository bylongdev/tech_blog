/** Validates original raster bytes and reports their detected file metadata. */
import sharp from "sharp";
import { IMAGE_LIMITS } from "../../config/image-worker.config.js";

export interface ImageMetadata {
	mediaType: "image/jpeg" | "image/png" | "image/webp";
	sizeBytes: number;
}

export class InvalidImageError extends Error {
	/** Records a safe, permanent validation outcome.
	 * @param code - Diagnostic code for rejected bytes.
	 */
	constructor(public readonly code: string) {
		super(code);
	}
}

/** Detects supported signatures before handing untrusted bytes to a decoder.
 * @param bytes - Original downloaded bytes.
 * @returns The detected raster format when supported.
 */
function rasterFormat(bytes: Buffer): "jpeg" | "png" | "webp" | undefined {
	if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
	if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
	if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
	return undefined;
}

/** Fully decodes a supported image to verify the unchanged original bytes.
 * @param bytes - Downloaded or previously published file contents.
 * @returns Detected media type and original file length.
 */
export async function validateImage(bytes: Buffer): Promise<ImageMetadata> {
	if (bytes.length > IMAGE_LIMITS.maxBytes) throw new InvalidImageError("download_too_large");
	const format = rasterFormat(bytes);
	if (!format) throw new InvalidImageError("unsupported_raster");
	const image = sharp(bytes, { failOn: "warning", limitInputPixels: IMAGE_LIMITS.maxPixels });
	try {
		const metadata = await image.metadata();
		if (metadata.format !== format || !metadata.width || !metadata.height || (metadata.pages ?? 1) > 1) {
			throw new InvalidImageError("unsupported_raster");
		}
		// Metadata only reads headers; statistics force decoding the image pixels.
		await image.stats();
	} catch (error) {
		if (error instanceof InvalidImageError) throw error;
		throw new InvalidImageError("invalid_raster");
	}
	return { mediaType: `image/${format}`, sizeBytes: bytes.length };
}
