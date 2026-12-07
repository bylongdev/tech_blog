/** Registers image work for explicitly selected articles without contacting Redis. */
import { prisma } from "@techblog/database/src/client.js";
import { ArticleImageService, ImageRequestError } from "../services/images/article-image.service.js";

/** Validates argument IDs and records their persisted image work.
 * @param ids - Stored article IDs forwarded by the package script.
 * @returns A promise for reporting the result and disconnecting from the database.
 */
async function requestArticleImages(ids: string[]): Promise<void> {
	try {
		const result = await new ArticleImageService().request(ids);
		console.log(`${result.registered} new image request(s), ${result.existing} already registered.`);
		if (result.withoutImages.length) console.log(`Articles without image URLs: ${result.withoutImages.join(", ")}`);
	} catch (error) {
		console.error(error instanceof ImageRequestError ? error.message : "Unable to register article image requests.");
		process.exitCode = 1;
	} finally {
		await prisma.$disconnect();
	}
}

const args = process.argv.slice(2);
await requestArticleImages(args[0] === "--" ? args.slice(1) : args);
