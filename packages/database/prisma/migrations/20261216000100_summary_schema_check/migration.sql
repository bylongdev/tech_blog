-- Register new saved pairs independently of legacy AI quality work.
ALTER TABLE "ArticleCandidate"
    ADD COLUMN "schemaRegistrationPending" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "schemaRunId" TEXT,
    ADD COLUMN "schemaAttempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "schemaDueAt" TIMESTAMP(3),
    ADD COLUMN "schemaToken" TEXT,
    ADD COLUMN "schemaExpiresAt" TIMESTAMP(3),
    ADD COLUMN "schemaError" VARCHAR(32),
    ADD CONSTRAINT "ArticleCandidate_schema_registration_check" CHECK (
        "schemaAttempts" BETWEEN 0 AND 3 AND
        ("schemaToken" IS NULL) = ("schemaExpiresAt" IS NULL) AND
        ("schemaToken" IS NULL OR "schemaAttempts" > 0) AND
        ("schemaDueAt" IS NULL OR "schemaAttempts" < 3) AND
        ("schemaError" IS NULL OR "schemaError" ~ '^[A-Z][A-Z0-9_]*$') AND
        CASE WHEN "schemaRegistrationPending" THEN
            "schemaRunId" IS NOT NULL AND "schemaError" IS NULL AND
            ("schemaDueAt" IS NULL) <> ("schemaToken" IS NULL)
        ELSE "schemaDueAt" IS NULL AND "schemaToken" IS NULL END
    );

CREATE INDEX "ArticleCandidate_schemaRegistrationPending_id_idx"
    ON "ArticleCandidate"("schemaRegistrationPending", "id");
CREATE INDEX "ArticleCandidate_schemaRegistrationPending_schemaDueAt_id_idx"
    ON "ArticleCandidate"("schemaRegistrationPending", "schemaDueAt", "id");
CREATE INDEX "ArticleCandidate_schema_lease_idx"
    ON "ArticleCandidate"("schemaRegistrationPending", "schemaExpiresAt", "id");

CREATE TYPE "SummarySchemaState" AS ENUM ('PENDING', 'RUNNING', 'RETRY_WAIT', 'VALID', 'INVALID', 'SKIPPED', 'ERROR');

CREATE TABLE "SummarySchemaCheck" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "candidateId" TEXT NOT NULL REFERENCES "ArticleCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "pairHash" TEXT NOT NULL,
    "rulesVersion" TEXT NOT NULL,
    "state" "SummarySchemaState" NOT NULL,
    "runId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "reasonCode" VARCHAR(32),
    "fieldPath" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "SummarySchemaCheck_identity_check" CHECK (
        "pairHash" ~ '^[0-9a-f]{64}$' AND length("rulesVersion") > 0 AND length("runId") > 0
    ),
    CONSTRAINT "SummarySchemaCheck_lifecycle_check" CHECK (
        "attempts" BETWEEN 0 AND 3 AND
        CASE "state"
            WHEN 'PENDING' THEN "attempts" = 0
            WHEN 'RETRY_WAIT' THEN "attempts" IN (1, 2)
            WHEN 'SKIPPED' THEN true
            ELSE "attempts" > 0
        END AND
        ("dueAt" IS NOT NULL) = ("state" IN ('PENDING', 'RETRY_WAIT')) AND
        ("leaseToken" IS NOT NULL) = ("state" = 'RUNNING') AND
        ("leaseExpiresAt" IS NOT NULL) = ("state" = 'RUNNING') AND
        ("finishedAt" IS NOT NULL) = ("state" IN ('VALID', 'INVALID', 'SKIPPED', 'ERROR'))
    ),
    CONSTRAINT "SummarySchemaCheck_diagnostic_check" CHECK (
        ("reasonCode" IS NOT NULL) = ("state" IN ('INVALID', 'SKIPPED', 'ERROR', 'RETRY_WAIT')) AND
        "reasonCode" ~ '^[A-Z][A-Z0-9_]*$' AND
        ("fieldPath" IS NOT NULL) = ("state" = 'INVALID') AND
        "fieldPath" ~ '^(summary|tldr([.](headline|context|points(\[[0-2]\]([.](label|detail))?)?))?)$'
    )
);

CREATE UNIQUE INDEX "SummarySchemaCheck_candidateId_pairHash_key" ON "SummarySchemaCheck"("candidateId", "pairHash");
CREATE INDEX "SummarySchemaCheck_state_dueAt_idx" ON "SummarySchemaCheck"("state", "dueAt");
CREATE INDEX "SummarySchemaCheck_state_leaseExpiresAt_idx" ON "SummarySchemaCheck"("state", "leaseExpiresAt");
