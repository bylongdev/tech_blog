# Saved pair validation

## Identity and storage

Add ArticleCandidate.schemaRegistrationPending, required boolean default false indexed with id. Do not backfill. Keep qualityRegistrationPending and QualityAssessment untouched by schema processing. Persist registration on ArticleCandidate with a run token, attempts (integer 0–3, default 0), nullable due time, lease expiry, claim token and safe error code. Index pending work by due time and id. Terminal registration ERROR blocks consumption and automatic claims.

Add SummarySchemaCheck with a cascading ArticleCandidate foreign key. Store one latest row per unique (candidateId, pairHash). Hash canonical UTF-8 JSON of the exact stored summary and tldr with SHA-256. Sort object keys recursively, preserve array order, unexpected fields, nulls, types and whitespace. Exclude status, timestamps, approval, source and metadata. Treat stored missing nullable fields as null. Never duplicate article text in results.

| Field group | Invariant |
| --- | --- |
| id, candidateId, pairHash, rulesVersion | Required. Version the shared rules. A rule change requires a new check before reuse |
| state | PENDING, RUNNING, RETRY_WAIT, VALID, INVALID, SKIPPED or ERROR |
| runId, attempts | Fresh run identity on explicit rerun. Count 0–3 persisted across restarts |
| dueAt, leaseToken, leaseExpiresAt | Due time only for queued work. Token and expiry only for RUNNING. Index state with due and expiry separately |
| reasonCode, fieldPath | Safe reason for INVALID, SKIPPED, ERROR and retry. Require path for INVALID. No user-controlled keys or values in diagnostics |
| createdAt, updatedAt, finishedAt | Completion timestamp only for terminal results |

## Transitions

1. A winning 004 generated write sets the schema flag in the same mutation. After commit, lock the candidate and reread its pair. Create or reuse work and clear the flag together. Initialize a new registration run on a winning write. Before registration, independently commit a due claim with a fresh token, increment attempts and set a 60-second lease. Require the same run and live claim to commit. On transient failure or lease expiry, retain the flag and retry after 5 then 30 seconds. On third failure or permanent fault set registration ERROR and stop automatic claims. Only an explicit request restarts that failed run. Discovery uses a wrapping ID cursor, skips exhausted or leased work and never resets counts. If the store is unavailable before reservation, no registration starts. Reconcile uncertain commits by rereading persisted state. Never rerun generation.
2. A single-ID request uses the same registration rules without scanning old articles. EXTRACTED, EMBEDDED, GROUPED and PROCESSED represent generated states. Validate missing fields as INVALID in those states. Known failed, pending or skipped generation yields SKIPPED. Recheck if eligibility changes. Missing IDs or unreadable inputs without identity return a safe operational error without fabricating a pair.
3. Claim due work atomically using database time, increment attempts and assign a unique 60-second lease. Validate outside the claim transaction. Competing claims exit. Transient failures and expired leases consume the reserved attempt and schedule retries after 5 then 30 seconds. After attempt three or permanent failure record ERROR. Explicit rerun starts a fresh run. Never auto-retry INVALID. Validation has its own budget independent of registration.
4. Lock candidate then check row before completion. Require matching run, lease, unexpired ownership, rules, eligibility and pair identity. On replacement discard late decisions, release obsolete work as SKIPPED with SUPERSEDED and preserve previously completed history. Never overwrite a newer winner. Repeated requests converge on active work. On A → B → A, reuse a completed VALID or INVALID only if rules match. Reopen SKIPPED/SUPERSEDED or outdated decisions under a fresh run on the same row. Never automatically reopen ERROR, even after a rule change. Reject late writes using the prior run token.
5. Currentness is derived. In a consistent read compare the present eligible pair and active rules to the saved VALID result. Block while registration is pending or in ERROR. Return only that checked snapshot. Recheck identity before any later dependent write. No candidate approval or status changes.
