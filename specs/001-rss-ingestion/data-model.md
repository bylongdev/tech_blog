# RSS Ingestion Data Model

## Source

Reuse `Source`. The worker uses its ID, publisher name, configured URL, source type, and enabled status. Only enabled `RSS` entries can be fetched. Treat a missing or unusable feed URL as a source failure and continue processing independent sources.

## Standardized article

Persist the standardized record as `RawArticle`.

| Field | Rule |
| --- | --- |
| `sourceId` | Required. Preserve the relationship to the configured publisher source. |
| `title`, `link` | Required. Store a usable title and original HTTP(S) article URL. |
| `guid` | Nullable. Preserve the publisher-provided GUID when available. Map missing or blank GUIDs to null for new articles. |
| `ingestionIdentity` | Required. Use `guid:<GUID>` or `url:<original URL>` within a source. |
| `content` | Required nonempty normalized publisher body for every new insert. Never fill from description, summary, snippet, or title. The column remains nullable only for historical compatibility; application validation rejects new invalid writes. |
| `bodySource` | Add nullable `ArticleBodySource` with values `RSS_CONTENT_ENCODED` and `ATOM_CONTENT`. Required alongside content on new inserts, mapped from verified feed format and original body field. Historical rows remain null unless independently verified; do not guess a backfill. |
| `summary`, `author`, `publishedAt` | Optional publisher metadata. Preserve available values and use null when unavailable, including an invalid optional date. `summary` never supplies a missing body. |
| `imageUrl` | Preserve usable HTTP(S) image URLs. Use an empty list when none are available. |
| `rawHtml` | Preserve the existing nullable field and historical values. New ingestion keeps cleaned text in `content` and `summary`. |
| `fetchedAt` | Record when the article was fetched. Keep it unchanged on a repeat. |

The uniqueness rule is `(sourceId, ingestionIdentity)`. When the same source and original URL recur and only one of the two entries has a GUID, the existing record and its stored identity stay unchanged. A source-level lock serializes those checks with insertion. An exact key conflict during concurrent insertion is a duplicate outcome. Other persistence failures are reported as failures. A URL may occur under multiple sources.

### Migration

The existing identity migration and its recorded verification below are historical. The 2026-12-08 body revision requires a separate forward migration adding `ArticleBodySource` and nullable `RawArticle.bodySource`, without changing old migration files or filling historical content from metadata. Preserve every existing ID, relation, content, and URL. Validate new inserts through the ingestion-owned database service, including direct programmatic callers. Shared `CreateRawArticleDto` now requires string `content` and an accepted `bodySource`; runtime guards remain necessary. After generation and migration, old null-provenance rows are retained for downstream rejection by feature 003, not treated as verified bodies.

Add and backfill the effective identity before enforcing its unique constraint. Derive it from existing nonblank GUIDs or the stored link for legacy missing GUIDs. Preserve record IDs, publisher data, and related article candidates. Report invalid fallback URLs or identity conflicts and roll back the migration transaction so the previous schema and records remain intact. After the backfill, replace the old unique source-and-GUID and global URL constraints with the new scoped uniqueness rule. Verify a clean database, an upgraded copy with legacy rows, and rollback on unusable legacy data.

## Fetch log

Reuse `FetchLog` and its current statuses. Count entries considered in the capped window and count records successfully stored separately. Report invalid entries with a safe per-entry reason, and distinguish duplicate skips from errors. Record source-level failures and continue with independent sources. Use operator logs as a fallback if a database log write fails.

For body rejection, use stable codes `MISSING_BODY`, `UNVERIFIED_BODY`, `EMPTY_BODY`, and `NAVIGATION_ONLY_BODY` with source ID and feed position. Reject before article/candidate/queue creation. A fetched batch with any rejected entry is PARTIAL even if stored count is zero; an actually empty feed remains SUCCESS. Both AI modes apply the same guard. Keep raw text and sensitive URLs out of diagnostics.
