# Verification state

## Relationships and fields

Source owns RawArticle records. A RawArticle has zero or one ArticleCandidate through the unique rawArticleId. The candidate ID identifies the management record. A raw entry alone cannot appear in either article collection. User.role and the existing authenticated session determine management access.

Add ArticleCandidate.approvedAt as nullable Prisma DateTime mapped to PostgreSQL timestamp(3), with no non-null default. A forward migration leaves all existing rows NULL. Keep existing IDs, relations, content, status and counters intact. Regenerate the shared client. No approval history, second flag or new status.

Verification is derived from approvedAt being present. Only a separate review process may set it for current content. All 005 interfaces are read-only with respect to granting approval.

## State transitions

| Committed event | Result for approvedAt | Reader effect |
| --- | --- | --- |
| Historical row at migration or new candidate | NULL | Hidden |
| Explicit prior approval for current version, simulated only in fixtures | Timestamp | Eligible |
| Generated bundle replaces content | NULL | Hidden until fresh approval |
| Body rejection, insufficient evidence, third malformed result or input overflow clearing content | NULL | Hidden |
| First or second format violation, claim, renewal, release, recovery, unchanged duplicate, stale write or rolled-back transaction | Unchanged | Previous visibility retained |
| Inspection or processing-only update without replacement | Unchanged | Previous visibility retained |

## Write integrity

In packages/database/src/services/summary-source.service.ts include the reset in the generated and rejected assignments and the shared EMPTY fragment. Keep RELEASE separate. Reuse the row lock and guarded update checking candidate, token, status, failure count and expiry against database time. A zero-row update leaves the winner untouched. Readers see either the old approved version or the newly hidden version, never the new content with the old timestamp. No reset on a failed operation that did not change content.

The existing ingestion path preserves duplicates. Any future replacement of the approved source body or generated bundle must invalidate approval in the same transaction. No new editing or reprocessing entry point is introduced.
