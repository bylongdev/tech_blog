/** Configures the shared RSS feed parser. */
import Parser from "rss-parser";

const parserClient = new Parser({
	customFields: {
		item: [["content:summary", "publisherSummary"], ["author", "publisherAuthor"]],
	},
});

export default parserClient;
