# 005 verification — 2026-12-15

Branch codex/005-article-visibility, baseline 3845991. Disposable Compose project techblog005check used PostgreSQL 55485 and Redis 56385 with no live ingestion. After the first 23 migrations the upgrade database held one historical EXTRACTED candidate linked to its original raw row with summary "original".

## Environment and migration

Both a fresh database and the historical upgrade reached migration 20261214020000_article_visibility with Prisma status current. The original candidate ID, raw ID, status and summary remained intact with NULL approval. Prisma validate, client generation and frozen-lockfile installation passed. Local scripts in .local-artifacts/005-visibility/ are ignored by Git and Docker. See [quickstart](quickstart.md) for execution. The synthetic fixture starts at zero approvals and restores 11 of 100 via explicit fixture assignments.

## Results

| Criterion | Evidence |
| --- | --- |
| SC-001 | Guest, USER and ADMIN public requests returned the same 10, 1 and 0 IDs for offsets 0, 10 and 20. Checked tied timestamps, default offset, malformed offsets, hidden body markers, query/header changes, no-store and a forced read error returning 500. Browser confirmed empty collection, load more, refresh and category reset. A separate blocked-read check with 12 eligible rows yielded one first page after switching categories during a PostgreSQL lock. |
| SC-002 | Hidden and unknown public IDs had the same 404 body. Guest and USER management list/detail returned 401 and 403 respectively. Guest dashboard navigation prompted login. |
| SC-003 | ADMIN listed and opened all 100 candidate IDs, including incomplete, rejected and failed records. Standalone RSS ID returned 404. Before and after snapshots matched. |
| SC-004 | Controlled SummarySourceService writes cleared approval on replacement, rejection, overflow, insufficient information and third format failure. Tested intermediate counters, renewal, expiration, stale attempts, release, recovery interruption, rollback with simultaneous read, reconnect and competing writes with one winner. The integrated run checked new public reads and ADMIN details before and after changes including fixture reapproval. Reviewed the empty update in save-articles.service.ts and no-claim return in meta-data-extracting.job.ts. Completed candidates skipped claims. No live AI requests. |
| SC-005 | Browser table pages had 6, 1, 0 and 4 Verified rows out of 25 each. All 100 rendered detail pages matched their API list labels in development and production builds. An EXTRACTED but Unverified detail showed both labels independently. |

Backend and focused worker TypeScript checks passed. Frontend production build passed. Frontend lint completed with three warnings and zero errors. Git whitespace check passed. Validation used local test services only, with no deployment or changes to the regular database.

## Phase 7 — 2026-12-15

T023 passed on disposable techblog005phase7. Dispatching the EXTRACTED candidate through MetaDataExtractingJob.extract made zero model calls and preserved the entire row, including approvedAt. In all five transition cases a separate Node process compared the persisted FAILED row digest with the pre-restart digest before resuming interrupted recovery, then verified only status and update time changed. After contention, each losing stale write returned false and left the complete winning row unchanged.

T024 passed on the production frontend build and isolated backend. Fresh requests at offsets 0, 10 and 20 matched the expected IDs for guest, USER and ADMIN. In the browser, ADMIN used the public homepage and Load More, then opened the management list and detail for c100 after each step. Both labels matched the persisted version. The replacement was a controlled fixture mutation, never triggered by a duplicate.

| Step | Public page sizes | c100 on page 2 | List and detail | Detail summary |
| --- | --- | --- | --- | --- |
| Baseline | 10 / 1 / 0 | Yes | Verified | Example 100 |
| Skipped claim | 10 / 1 / 0 | Yes | Verified | Example 100 |
| Replacement | 10 / 0 / 0 | No | Unverified | Replacement 100 |
| Fixture reapproval | 10 / 1 / 0 | Yes | Verified | Replacement 100 |

The first page stayed unchanged. The management collection retained all 100 candidates throughout. No live AI, production data or application code changes were needed for Phase 7.
