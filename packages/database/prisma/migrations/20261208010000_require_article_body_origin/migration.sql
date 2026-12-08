-- Preserve historical content without guessing its publisher-field origin.
CREATE TYPE "ArticleBodySource" AS ENUM ('RSS_CONTENT_ENCODED', 'ATOM_CONTENT');
ALTER TABLE "RawArticle" ADD COLUMN "bodySource" "ArticleBodySource";
