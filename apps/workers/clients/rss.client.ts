/** Preserves native RSS/Atom body provenance before parser aliases obscure its origin. */
import Parser from "rss-parser";
import type { ArticleBodySource } from "@techblog/shared";

export interface PublisherRssItem extends Parser.Item {
	"content:encoded"?: unknown;
	publisherBody?: unknown;
	bodySource?: ArticleBodySource;
	publisherSummary?: string;
	publisherDescription?: string;
	publisherAuthor?: string;
}

type PublisherFeed = Parser.Output<PublisherRssItem>;
interface AtomEntry { content?: unknown[] }
interface ParserBodyHooks {
	buildRSS(channel: unknown, items: unknown[]): PublisherFeed;
	parseItemAtom(entry: AtomEntry): PublisherRssItem;
}

// rss-parser's runtime builders identify the XML format; its declarations omit these hooks.
// Fail explicitly if a dependency upgrade removes them instead of trusting generic content.
const parserHooks = Parser.prototype as unknown as ParserBodyHooks;

class PublisherBodyParser extends Parser<object, PublisherRssItem> {
	/** Configures publisher fields and checks the format-specific parser hooks.
	 * @returns A parser retaining native body origins.
	 */
	constructor() {
		super({ customFields: { item: [
			["content:summary", "publisherSummary"], ["description", "publisherDescription"], ["author", "publisherAuthor"],
		] } });
		if (typeof parserHooks.buildRSS !== "function" || typeof parserHooks.parseItemAtom !== "function") {
			throw new Error("RSS parser body provenance hooks are unavailable.");
		}
	}

	/** Tags RSS body only when its native encoded field exists.
	 * @param channel - Parsed RSS channel supplied by rss-parser.
	 * @param items - Native RSS entries supplied by rss-parser.
	 * @returns Parsed entries with verified encoded-body origin where available.
	 */
	buildRSS(channel: unknown, items: unknown[]): PublisherFeed {
		const feed = parserHooks.buildRSS.call(this, channel, items);
		for (const item of feed.items) {
			if (item["content:encoded"] === undefined) continue;
			item.publisherBody = item["content:encoded"];
			item.bodySource = "RSS_CONTENT_ENCODED";
		}
		return feed;
	}

	/** Tags Atom content using the native entry rather than a generic parser alias.
	 * @param entry - Native Atom entry supplied by rss-parser.
	 * @returns An entry carrying Atom body origin only when native content exists.
	 */
	parseItemAtom(entry: AtomEntry): PublisherRssItem {
		const item = parserHooks.parseItemAtom.call(this, entry);
		if (entry.content?.length) {
			item.publisherBody = item.content;
			item.bodySource = "ATOM_CONTENT";
		}
		return item;
	}
}

const parserClient = new PublisherBodyParser();

export default parserClient;
