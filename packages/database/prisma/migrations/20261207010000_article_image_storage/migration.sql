-- Add durable image work and metadata, leaving existing articles intact.
BEGIN;

CREATE TYPE "ArticleImageStatus" AS ENUM ('PENDING', 'PROCESSING', 'STORED', 'FAILED', 'REJECTED');

CREATE TABLE "ArticleImage" (
    "id" TEXT NOT NULL,
    "rawArticleId" TEXT NOT NULL,
    "originalUrl" TEXT NOT NULL,
    "status" "ArticleImageStatus" NOT NULL DEFAULT 'PENDING',
    "storageKey" TEXT,
    "mediaType" TEXT,
    "sizeBytes" INTEGER,
    "storedAt" TIMESTAMP(3),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ArticleImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RawArticle_createdAt_id_idx" ON "RawArticle"("createdAt", "id");
CREATE UNIQUE INDEX "ArticleImage_rawArticleId_originalUrl_key" ON "ArticleImage"("rawArticleId", "originalUrl");
CREATE INDEX "ArticleImage_status_nextAttemptAt_id_idx" ON "ArticleImage"("status", "nextAttemptAt", "id");
CREATE INDEX "ArticleImage_status_leaseExpiresAt_id_idx" ON "ArticleImage"("status", "leaseExpiresAt", "id");
ALTER TABLE "ArticleImage" ADD CONSTRAINT "ArticleImage_rawArticleId_fkey"
    FOREIGN KEY ("rawArticleId") REFERENCES "RawArticle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
