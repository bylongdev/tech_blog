-- A permanent source-input rejection must not re-enter transient recovery.
ALTER TYPE "CandidateStatus" ADD VALUE 'REJECTED';
ALTER TABLE "ArticleCandidate"
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3);

-- Compare enum text so this migration need not use the new enum value before commit.
ALTER TABLE "ArticleCandidate" ADD CONSTRAINT "ArticleCandidate_rejection_outcome_check" CHECK (
  ("status"::text <> 'REJECTED' AND "rejectionReason" IS NULL AND "rejectedAt" IS NULL)
  OR
  ("status"::text = 'REJECTED' AND "rejectionReason" IS NOT NULL AND
   "rejectionReason" IN ('MISSING_BODY', 'UNVERIFIED_BODY', 'EMPTY_BODY', 'NAVIGATION_ONLY_BODY') AND
   "rejectedAt" IS NOT NULL AND "summary" IS NULL AND "tldr" IS NULL)
);
