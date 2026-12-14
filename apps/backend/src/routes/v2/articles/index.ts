/** Serves the public list with a bounded, validated offset. */
import { HttpError } from "../../../lib/http-error.js";
import { Router } from "express";

import type { Request, Response } from "express";
import { asyncHandler } from "../../../middleware/async-handler.js";

import { ArticleServiceV2 } from "../../../services/article.service.js";

export const articlesRouter: Router = Router();

const MAX_OFFSET = 2_147_483_647;

/** Parse one unsigned decimal offset.
 * @param value - Raw skip query parameter.
 * @returns Zero for omitted offsets, otherwise a validated number.
 * @throws HttpError for malformed or unsupported offsets.
 */
function parseOffset(value: unknown): number {
	if (value === undefined) return 0;
	if (typeof value !== "string" || !/^[0-9]+$/.test(value) || Number(value) > MAX_OFFSET) {
		throw new HttpError(400, "Invalid article offset.");
	}
	return Number(value);
}

articlesRouter.get(
	"/",
	asyncHandler(async (req: Request, res: Response): Promise<void> => {
		res.set("Cache-Control", "no-store");
		const articles = await new ArticleServiceV2().listArticles(parseOffset(req.query.skip));
		res.status(200).json({ articles });
	}),
);
