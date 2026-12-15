# Quality assessment data model

## Ownership and identity

Add QualityAssessment in packages/database/prisma/schema.prisma via a forward migration. Each ArticleCandidate has zero or more assessments. Use its ID as a foreign key with cascading deletion to preserve existing delete behavior. No backfill. Neither RawArticle nor candidate approval, generation fields or status are written by the assessor.

Add ArticleCandidate.qualityRegistrationPending (required Boolean, default false) with an index on (qualityRegistrationPending, id). Existing rows stay false. Exclude the flag from the input hash. Only the winning 004 write sets it true alongside the pair. A rolled-back write leaves no new work.

| Field group | Constraints |
| --- | --- |
| id, candidateId, inputHash, rubricVersion | Opaque primary key. Unique (candidateId, inputHash, rubricVersion). All required. |
| origin, state | AUTO or OPERATOR. Required lifecycle state below. Index (state, nextAttemptAt) and (state, leaseExpiresAt). |
| attempts, nextAttemptAt | Integer 0–3 initially 0. A due time is required for queued work. Duplicates cannot reset attempts. |
| leaseToken, leaseExpiresAt | Both present only during IN_FLIGHT. Use the database clock and a fresh token per claim. |
| result, outcome, completedAt | All present only for COMPLETED. Validated JSON holds both six-dimension cards, totals in hundredths, findings and language decision. Outcome is PASSED, NEEDS_REVIEW or FAILED. |
| reasonCode, createdAt, updatedAt | Bounded reason for retry, error, skip or stale state. Required timestamps. No raw provider errors or article copies. |

Compute SHA-256 over canonical UTF-8 JSON with fixed field order covering raw ID, title, original link, body origin, committed body, summary and complete TL;DR (headline, context, ordered label/detail points). Preserve exact values and nulls. Use the same shared helper in both entry paths and all comparisons. A malformed historical pair gets a stable digest of the actual stored fields before validation. The rubric identifier pins weights, thresholds, instructions, evaluator model and schema. A changed rubric does not initiate bulk reassessment.

## State transitions

1. Lock candidate and raw input consistently. After 004 commits, AUTO registration locks and rereads the current flagged pair. Ignore already cleared flags. In a separate transaction create or reuse its assessment and clear the flag together. Registration failure rolls back only this transaction. Retry flagged rows at startup and during sweeps. Never clear a replacement's flag from an older snapshot. Dispatch by ID only after registration commits. Explicit single-ID requests register OPERATOR work. Concurrent requests converge on the unique row. Reuse completed results. Return existing terminal errors without silently starting another run.
2. Check 003 provenance and ready body, 004 usable pair and absence of a terminal non-generation outcome. Missing or invalid inputs become SKIPPED with a reason and zero calls. Missing IDs return an explicit error. Processing-only changes such as embedding do not invalidate a usable pair.
3. Publish due PENDING or RETRY_WAIT IDs. In a short transaction, recheck eligibility, version and attempts, atomically increment attempts and acquire IN_FLIGHT ownership. Competing or repeated jobs without a valid claim exit. No open transaction across inference.
4. Apply [retry rules](contracts/worker.md). For a retryable error below the cap store RETRY_WAIT, next due time and reason. Otherwise store ERROR. Clear ownership on every exit. A sweeper converts expired IN_FLIGHT rows to ERROR with UNKNOWN_COMPLETION, never directly to another call.
5. For a valid result lock the candidate, raw row and assessment in the same order as registration. Require unchanged inputs and active rubric, live token, expected attempt and unexpired lease in the write. Atomically store the full validated result and COMPLETED. Losing writes cannot modify a winner. A superseded active input becomes STALE without a decision. A previously completed assessment is historical whenever the current identity differs. If identical content returns, reuse its completed record. Reactivate an identical STALE row only on a new eligible trigger and only if no call was reserved. Otherwise report an operational conflict.
6. On commit uncertainty reread by identity. Accept an already committed matching result. While live, retry only the same validated write. If persistence remains unavailable log a safe error and let expiry finalize the unresolved reservation. Never turn a storage failure into a new AI request.

## Reference data

Keep the benchmark outside operational tables. Case ID links blinded input to a private human label and an optional list of unique defect IDs, affected fields, claims and reference evidence. The [benchmark contract](contracts/benchmark.md) defines validation and reporting.
