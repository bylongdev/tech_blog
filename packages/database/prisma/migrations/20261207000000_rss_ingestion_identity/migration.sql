-- Backfill source-scoped ingestion identities and preserve existing articles.
BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "RawArticle"
        WHERE COALESCE(btrim("guid"), '') = ''
          AND "link" !~* '^https?://[^/?#[:space:]]+[^[:space:]]*$'
    ) THEN
        RAISE EXCEPTION 'RSS migration stopped: legacy articles without a GUID contain invalid fallback URLs';
    END IF;
END $$;

ALTER TABLE "RawArticle" ADD COLUMN "ingestionIdentity" TEXT;

UPDATE "RawArticle"
SET "ingestionIdentity" = CASE
    WHEN COALESCE(btrim("guid"), '') <> '' THEN 'guid:' || "guid"
    ELSE 'url:' || "link"
END;

ALTER TABLE "RawArticle" ALTER COLUMN "ingestionIdentity" SET NOT NULL;
CREATE UNIQUE INDEX "RawArticle_sourceId_ingestionIdentity_key"
    ON "RawArticle"("sourceId", "ingestionIdentity");
CREATE INDEX "RawArticle_sourceId_link_idx" ON "RawArticle"("sourceId", "link");
DROP INDEX "RawArticle_sourceId_guid_key";
DROP INDEX "RawArticle_link_key";

COMMIT;
