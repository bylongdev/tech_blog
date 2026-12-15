-- Keep quality history independent of generation and approval. Existing rows have no work.
CREATE TYPE "QualityOrigin" AS ENUM ('AUTO', 'OPERATOR');
CREATE TYPE "QualityState" AS ENUM ('PENDING', 'IN_FLIGHT', 'RETRY_WAIT', 'COMPLETED', 'ERROR', 'SKIPPED', 'STALE');
CREATE TYPE "QualityOutcome" AS ENUM ('PASSED', 'NEEDS_REVIEW', 'FAILED');

ALTER TABLE "ArticleCandidate" ADD COLUMN "qualityRegistrationPending" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "ArticleCandidate_qualityRegistrationPending_id_idx" ON "ArticleCandidate"("qualityRegistrationPending", "id");

CREATE TABLE "QualityAssessment" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "rubricVersion" TEXT NOT NULL,
    "origin" "QualityOrigin" NOT NULL,
    "state" "QualityState" NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "result" JSONB,
    "outcome" "QualityOutcome",
    "completedAt" TIMESTAMP(3),
    "reasonCode" VARCHAR(32),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QualityAssessment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QualityAssessment_identity_check" CHECK ("inputHash" ~ '^[0-9a-f]{64}$' AND length("rubricVersion") > 0),
    CONSTRAINT "QualityAssessment_attempts_check" CHECK (
        "attempts" BETWEEN 0 AND 3 AND
        CASE "state"
            WHEN 'PENDING' THEN "attempts" = 0
            WHEN 'SKIPPED' THEN "attempts" = 0
            WHEN 'RETRY_WAIT' THEN "attempts" IN (1, 2)
            WHEN 'STALE' THEN true
            ELSE "attempts" > 0
        END
    ),
    CONSTRAINT "QualityAssessment_due_check" CHECK (("nextAttemptAt" IS NOT NULL) = ("state" IN ('PENDING', 'RETRY_WAIT'))),
    CONSTRAINT "QualityAssessment_lease_check" CHECK (
        ("leaseToken" IS NOT NULL) = ("state" = 'IN_FLIGHT') AND
        ("leaseExpiresAt" IS NOT NULL) = ("state" = 'IN_FLIGHT')
    ),
    CONSTRAINT "QualityAssessment_result_check" CHECK (
        ("result" IS NOT NULL) = ("state" = 'COMPLETED') AND
        ("outcome" IS NOT NULL) = ("state" = 'COMPLETED') AND
        ("completedAt" IS NOT NULL) = ("state" = 'COMPLETED') AND
        ("result" IS NULL OR (jsonb_typeof("result") = 'object' AND ("result"->>'outcome' = "outcome"::text) IS TRUE))
    ),
    CONSTRAINT "QualityAssessment_reason_check" CHECK (
        ("reasonCode" IS NOT NULL) = ("state" IN ('RETRY_WAIT', 'ERROR', 'SKIPPED', 'STALE')) AND
        CASE "state"
            WHEN 'RETRY_WAIT' THEN "reasonCode" IN ('TIMEOUT', 'TRANSPORT', 'RATE_LIMIT', 'SERVER', 'INVALID_FORMAT')
            WHEN 'ERROR' THEN "reasonCode" IN (
                'TIMEOUT', 'TRANSPORT', 'RATE_LIMIT', 'SERVER', 'INVALID_FORMAT',
                'REFUSAL', 'PERMANENT_REQUEST', 'INPUT_TOO_LONG', 'UNKNOWN_COMPLETION'
            )
            WHEN 'SKIPPED' THEN "reasonCode" IN ('MISSING_EVIDENCE', 'UNUSABLE_PAIR', 'TERMINAL_GENERATION')
            WHEN 'STALE' THEN "reasonCode" IN ('INPUT_CHANGED', 'RUBRIC_CHANGED')
            ELSE true
        END
    ),
    CONSTRAINT "QualityAssessment_candidateId_fkey" FOREIGN KEY ("candidateId")
        REFERENCES "ArticleCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "QualityAssessment_candidateId_inputHash_rubricVersion_key"
    ON "QualityAssessment"("candidateId", "inputHash", "rubricVersion");
CREATE INDEX "QualityAssessment_state_nextAttemptAt_idx" ON "QualityAssessment"("state", "nextAttemptAt");
CREATE INDEX "QualityAssessment_state_leaseExpiresAt_idx" ON "QualityAssessment"("state", "leaseExpiresAt");
