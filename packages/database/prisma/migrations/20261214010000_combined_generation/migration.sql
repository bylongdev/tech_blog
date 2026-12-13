-- Keep historical candidate results intact and constrain new terminal outcomes.
ALTER TYPE "CandidateStatus" ADD VALUE 'FORMAT_FAILED';
ALTER TYPE "CandidateStatus" ADD VALUE 'INPUT_TOO_LONG';
ALTER TYPE "CandidateStatus" ADD VALUE 'NOT_SUMMARIZABLE';

ALTER TABLE "ArticleCandidate"
  ADD COLUMN "generationToken" TEXT,
  ADD COLUMN "generationExpiresAt" TIMESTAMP(3),
  ADD COLUMN "formatFailureCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "notSummarizableReason" TEXT,
  ADD COLUMN "notSummarizableAt" TIMESTAMP(3),
  ADD CHECK ("formatFailureCount" BETWEEN 0 AND 3 AND
    (status::text = 'FORMAT_FAILED') = ("formatFailureCount" = 3)),
  ADD CHECK (("generationToken" IS NULL AND "generationExpiresAt" IS NULL) OR
    ("generationToken" IS NOT NULL AND "generationExpiresAt" IS NOT NULL AND status::text IN ('QUEUED','FAILED'))),
  ADD CHECK ((status::text <> 'NOT_SUMMARIZABLE' AND "notSummarizableReason" IS NULL AND "notSummarizableAt" IS NULL) OR
    (status::text = 'NOT_SUMMARIZABLE' AND "notSummarizableReason" IS NOT NULL AND
     "notSummarizableReason" = 'INSUFFICIENT_INFORMATION' AND "notSummarizableAt" IS NOT NULL)),
  ADD CHECK (status::text NOT IN ('NOT_SUMMARIZABLE','FORMAT_FAILED','INPUT_TOO_LONG') OR
    (category IS NULL AND "subCategory" IS NULL AND class IS NULL AND event IS NULL AND summary IS NULL AND tldr IS NULL
     AND entities IS NOT NULL AND cardinality(entities) = 0 AND products IS NOT NULL AND cardinality(products) = 0));
