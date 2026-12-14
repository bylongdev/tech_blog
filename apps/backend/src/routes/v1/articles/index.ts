/** Authenticated administrator article operations. */
import { Router } from "express";
import type { Request, Response } from "express";
import { asyncHandler } from "../../../middleware/async-handler.js";

import { HttpError } from "../../../lib/http-error.js";
import { ArticleService } from "../../../services/article.service.js";

export const articlesRouter: Router = Router();

articlesRouter.get(
	"/",
	asyncHandler(async (_req: Request, res: Response): Promise<void> => {
		res.set("Cache-Control", "private, no-store");
		const articleService = new ArticleService();
		const articles = await articleService.listArticles();
		res.status(200).json({ articles });
	}),
);

articlesRouter.get(
	"/count-by-month",
	asyncHandler(async (req: Request, res: Response) => {
		const articleService = new ArticleService();
		const countByMonth = await articleService.countArticlesByMonth();
		res.status(200).json({ countByMonth });
	}),
);

articlesRouter.get(
	"/:id",
	asyncHandler(async (req: Request, res: Response): Promise<void> => {
		res.set("Cache-Control", "private, no-store");
		const { id } = req.params;

		if (!id || Array.isArray(id)) {
			throw new HttpError(400, "Article ID is required.");
		}

		const articleService = new ArticleService();
		const article = await articleService.getArticleById(id);

		if (!article) {
			throw new HttpError(404, "Article not found.");
		}

		res.status(200).json({ article });
	}),
);

// Delete an article by ID
articlesRouter.delete(
	"/:id",
	asyncHandler(async (req: Request, res: Response) => {
		const { id } = req.params;
		if (!id || Array.isArray(id)) {
			throw new HttpError(400, "Article ID is required.");
		}
		const articleService = new ArticleService();
		const deletedArticle = await articleService.deleteArticleById(id);

		if (!deletedArticle) {
			throw new HttpError(404, "Article not found.");
		}
		res.status(200).json({ message: "Article deleted successfully." });
	}),
);
