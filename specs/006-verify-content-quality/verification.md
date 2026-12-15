# Schema verification

## Phase 6 — T023–T026

On the disposable schema006 database, pnpm wk:schema:check and the focused strict TypeScript check passed. No live feeds or model calls.

- T023 — Failed registrations stopped after three transient failures or one permanent failure. An independent candidate passed, and manual recovery retained a separate validation budget.
- T024 — Before correction the obsolete-rule fixture returned SKIPPED. With the fix, PENDING, RETRY_WAIT and RUNNING each produced a fresh VALID run without another generation or request. Late owners were rejected. ERROR remained untouched.
- T025 — With 100 older checks and 100 new registrations, exactly 100 older checks ran on pass one and all 200 were complete after pass two.
- T026 — The worker blocked non-VALID states. A forced rollback after the actual guarded generation update left no work. Two isolated listener processes preserved a paused synthetic article-quality job at zero attempts with no additional dispatch. The check removed its fixtures. PostgreSQL had zero schema check rows afterward.

## T022 — Controlled cutover and rollback

- SC-001 through SC-003 passed in the pure and integrated runs below, including the final replay on both databases. The two stages independently reached third-attempt success and refused a fourth automatic claim after exhaustion. Late owners could not overwrite a newer version.
- SC-004 passed in controlled checks. A simulated 004 commit was recovered by the standalone listener with AI disabled. Two additional process restarts preserved the waiting job, existing assessment rows, flags and approval. Legacy live request and evaluate commands reported QUALITY_ASSESSMENT_PAUSED. No provider requests or live ingestion ran.
- Rehearsed rollback by stopping listeners and simulating a write without a registration marker. Both workspace commands returned the same VALID check after explicit reconciliation with Redis offline. Redis restart preserved the paused job ID. No old production binaries were deployed.
- Focused strict TypeScript, Prisma validation, generation, migration status, schema diff and whitespace checks passed. Removed only techblog006schema containers, volumes and network.
- Constitution review covered bounded diagnostic fields, input integrity, durable isolated recovery, independent editorial approval and the single schema-validation function. No changes to reader or admin queries. Synthetic acceptance does not grant editorial approval.

## Setup and story evidence

T010 — The pure checks passed 24 invalid cases, 0–3 point inputs, 004 parity, non-mutation, field paths and canonical hash cases. Initial test runs failed on the missing validator and persistence modules before implementation.

T020 — pnpm wk:schema:check passed on fresh and upgraded stores. The worker ran the request and status commands in child processes and cleaned up synthetic records. Checked missing and invalid arguments, terminal and expired claims, third-attempt success, exhausted stages with manual recovery, stale writes, blocked reads and guarded writes, A → B → A and rule changes. No HTTP calls observed. Focused strict TypeScript and migration diff passed.

T005 — Prisma validate, deploy and status on fresh and upgrade targets passed. Client 7.8.0 generated. Two candidates, one approval, both quality flags, pending and completed rows survived. Zero schema rows. Duplicate identity and attempt count 4 rejected.

Branch `codex/006-validate-summary-schema` from 3c8dee1. Existing staged work preserved. All 16 requirements checklist entries passed before implementation.

Compose project techblog006schema used PostgreSQL 17 on 55496 and Redis 7 on 56396. Seeded the baseline upgrade database with two synthetic candidates, one approval, legacy flags and a pending assessment. Paused a synthetic article-quality job. Fresh database reserved separately. No live providers or feeds.
