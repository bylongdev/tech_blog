/** Fetches RSS feeds and converts publisher entries into standardized articles. */
import { normalizeArticleBody, validateArticleBody, type CreateRawArticleDto } from "@techblog/shared";
import parserClient, { type PublisherRssItem } from "../clients/rss.client.js";
import type { FetchResult, IFetcher } from "./IFetcher.js";

const MAX_ENTRIES_PER_FEED = 20;

type RssItem = PublisherRssItem;

/** Extracts plain text from an optional RSS field.
 * @param value - Publisher-provided text or markup.
 * @returns Cleaned text when nonempty.
 */
function cleanText(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const text = value
		.replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
		.replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return text || undefined;
}

/** Checks whether a value is an absolute public-facing HTTP URL.
 * @param value - URL supplied by the source or an RSS entry.
 * @returns The trimmed original URL if usable.
 */
export function usableHttpUrl(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const original = value.trim();
	if (!/^https?:\/\/[^\s]+$/i.test(original)) return undefined;
	try {
		const url = new URL(original);
		return url.username || url.password ? undefined : original;
	} catch {
		return undefined;
	}
}

/** Collects safe image links from the item's supplied HTML and enclosure.
 * @param item - Publisher entry containing optional image metadata.
 * @returns Distinct usable image URLs.
 */
function getImages(item: RssItem): string[] {
	const html = typeof item["content:encoded"] === "string" ? item["content:encoded"] : item.content;
	const urls = typeof html === "string"
		? Array.from(html.matchAll(/<img\b[^>]*?\s+src\s*=\s*(["'])(.*?)\1/gi), (tag) => tag[2])
		: [];
	if (item.enclosure?.type?.startsWith("image/")) urls.push(item.enclosure.url);
	return [...new Set(urls.map(usableHttpUrl).filter((url): url is string => url !== undefined))];
}

export class Fetcher implements IFetcher {
	/** Creates a fetcher for a registered RSS source.
	 * @param sourceId - Stable ID of the registered publisher source.
	 * @param sourceUrl - Validated RSS feed URL.
	 */
	constructor(
		private readonly sourceId: string,
		private readonly sourceUrl: string,
	) {}

	/** Fetches the source and normalizes the leading feed entries in order.
	 * @returns Standardized records and the position and reason for each skipped entry.
	 */
	public async fetch(): Promise<FetchResult> {
		const feed = await parserClient.parseURL(this.sourceUrl);
		const items = feed.items.slice(0, MAX_ENTRIES_PER_FEED);
		const result: FetchResult = { itemsFound: items.length, articles: [], rejected: [] };
		const fetchedAt = new Date();

		for (const [index, item] of items.entries()) {
			const article = this.normalize(item, fetchedAt);
			if (typeof article === "string") {
				result.rejected.push({ position: index + 1, reason: article });
				continue;
			}
			result.articles.push({ ...article, feedPosition: index + 1 });
		}
		return result;
	}

	/** Maps a feed item to the ingestion contract.
	 * @param item - Entry returned by the RSS parser.
	 * @param fetchedAt - Shared fetch time for the batch.
	 * @returns A standardized article or a safe rejection reason.
	 */
	private normalize(item: RssItem, fetchedAt: Date): CreateRawArticleDto | string {
		const title = cleanText(item.title);
		if (!title) return "missing usable title";
		const link = usableHttpUrl(item.link);
		if (!link) return "missing usable original URL";

		const guid = typeof item.guid === "string" && item.guid.trim() ? item.guid : undefined;
		if (typeof item.publisherBody !== "string") {
			return item.publisherBody !== undefined || cleanText(item.content) || cleanText(item.contentSnippet)
				? "UNVERIFIED_BODY" : "MISSING_BODY";
		}
		const body = validateArticleBody(normalizeArticleBody(item.publisherBody), item.bodySource);
		if (!body.valid) return body.reason;
		const summary = cleanText(item.publisherSummary) ?? cleanText(item.publisherDescription) ?? cleanText(item.summary);
		const author = cleanText(item.creator) ?? cleanText(item.publisherAuthor);
		const publishedAt = item.isoDate || item.pubDate;
		const date = typeof publishedAt === "string" ? new Date(publishedAt) : undefined;

		return {
			sourceId: this.sourceId,
			title,
			link,
			ingestionIdentity: guid ? `guid:${guid}` : `url:${link}`,
			imageUrl: getImages(item),
			fetchedAt,
			content: body.body,
			bodySource: body.bodySource,
			...(guid ? { guid } : {}),
			...(summary ? { summary } : {}),
			...(author ? { author } : {}),
			...(date && Number.isFinite(date.getTime()) ? { publishedAt: date } : {}),
		};
	}
}
