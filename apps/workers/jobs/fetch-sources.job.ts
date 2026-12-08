/** Coordinates source selection, normalization, storage, and failure isolation for RSS ingestion. */
import { prisma } from "@techblog/database/src/client.js";
import { Fetcher, usableHttpUrl } from "../fetchers/fetcher.js";
import { RawArticleService } from "../services/crud/save-articles.service.js";
import { FetchLogService } from "../services/logs/fetch-log.service.js";

/** Fetches enabled RSS sources and records the outcome of each source separately.
 * @param aiEnabled - Whether new articles enter downstream AI processing.
 * @returns A promise that resolves after the eligible sources have been processed.
 */
async function fetchSources(aiEnabled: boolean): Promise<void> {
	const sources = await prisma.source.findMany({ where: { fetchType: "RSS", enabled: true } });
	const logs = new FetchLogService();
	const articles = new RawArticleService();

	for (const source of sources) {
		let logId: string | undefined;
		try {
			logId = (await logs.start(source.id)).id;
		} catch {
			console.error(`Could not start fetch log for source ${source.id}.`);
		}

		let failure = "Missing or invalid RSS feed URL";
		try {
			const url = usableHttpUrl(source.url);
			if (!url) throw new Error(failure);
			failure = "RSS feed fetch or parsing failed";
			const result = await new Fetcher(source.id, url).fetch();
			failure = "RSS article persistence failed";
			const counts = await articles.bulkSave(result.articles, aiEnabled);
			const rejected = [...result.rejected, ...counts.rejected];
			const reasons = rejected.map((item) => `Entry ${item.position}: ${item.reason}`);
			if (counts.failed) reasons.push(`${counts.failed} article(s) failed to store`);
			const partial = reasons.length ? reasons.join("; ") : undefined;
			console.log(`RSS source ${source.id}: ${result.itemsFound} considered, ${counts.stored} stored, ${counts.duplicate} repeated, ${rejected.length} rejected, ${counts.failed} failed.`);
			if (partial) console.warn(`RSS source ${source.id}: ${partial}`);
			if (logId) {
				try {
					await logs.finish(logId, { itemsFound: result.itemsFound, itemsProcessed: counts.stored }, partial);
				} catch {
					console.error(`Could not finish fetch log for source ${source.id}.`);
				}
			}
		} catch {
			console.error(`RSS source ${source.id}: ${failure}.`);
			if (logId) {
				try {
					await logs.failed(logId, failure);
				} catch {
					console.error(`Could not record fetch failure for source ${source.id}.`);
				}
			}
		}
	}
}

export { fetchSources };
