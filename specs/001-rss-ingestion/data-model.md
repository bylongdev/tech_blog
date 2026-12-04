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
| `content`, `summary`, `author`, `publishedAt` | Preserve available values. Store cleaned article text and publisher metadata. Use null for unavailable values, including an invalid optional date. |
| `imageUrl` | Preserve usable HTTP(S) image URLs. Use an empty list when none are available. |
| `rawHtml` | Preserve the existing nullable field and historical values. New ingestion keeps cleaned text in `content` and `summary`. |
| `fetchedAt` | Record when the article was fetched. Keep it unchanged on a repeat. |

The uniqueness rule is `(sourceId, ingestionIdentity)`. An existing record stays unchanged. An exact key conflict during concurrent insertion is a duplicate outcome. Other persistence failures are reported as failures. A URL may occur under multiple sources. The fallback applies while a feed entry lacks a GUID, without reconciling changes to an entry’s identity across runs.

### Migration

Add and backfill the effective identity before enforcing its unique constraint. Derive it from existing nonblank GUIDs or the stored link for legacy missing GUIDs. Preserve record IDs, publisher data, and related article candidates. Check for invalid fallback URLs and key conflicts before finalizing the migration. Report any conflicting or unusable legacy rows for review and keep migration history intact. After the backfill, replace the old unique source-and-GUID and global URL constraints with the new scoped uniqueness rule. Verify both a clean database and an upgraded copy with legacy rows.

## Fetch log

Reuse `FetchLog` and its current statuses. Count entries considered in the capped window and count records successfully stored separately. Report invalid entries with a safe per-entry reason, and distinguish duplicate skips from errors. Record source-level failures and continue with independent sources. Use operator logs as a fallback if a database log write fails.
