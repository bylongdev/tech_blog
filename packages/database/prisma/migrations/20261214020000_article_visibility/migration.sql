-- Only explicit approval of the current version permits reader access.
ALTER TABLE "ArticleCandidate" ADD COLUMN "approvedAt" TIMESTAMP(3);
