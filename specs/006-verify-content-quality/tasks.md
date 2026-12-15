# Tasks: Validate Summary and TL;DR Schema

**Input** — [Spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [worker contract](contracts/worker.md) and [quickstart](quickstart.md).

## Format: `[ID] [P?] [Story] Description`

IDs follow execution order. [P] denotes independent work within the groups below. Story labels apply only to story phases.

## Path Conventions

Paths start at the repository root. Use only the active schema documents. Archived quality tasks are historical.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Confirm or create the dedicated codex/006-validate-summary-schema branch before implementation. Verify .specify/feature.json points to the active 006 directory. Preserve staged work and record the baseline in specs/006-verify-content-quality/verification.md.
- [X] T002 Prepare isolated fresh and upgrade targets using docker-compose.yml and specs/006-verify-content-quality/quickstart.md. Verify ports and credentials, seed synthetic 005 approvals, historical pairs, waiting quality jobs, flags and results on the pre-change database. Block live feeds and provider calls.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 [P] Define schema states, rules version, safe path and reason types, versioned result and operator DTOs in packages/shared/DTO/summary-schema.dto.ts and export from packages/shared/index.ts per contracts/worker.md.
- [X] T004 [P] Update packages/database/prisma/schema.prisma and create packages/database/prisma/migrations/20261216000100_summary_schema_check/migration.sql with matching constraints and indexes. “Add ArticleCandidate.schemaRegistrationPending, required boolean default false indexed with id. Do not backfill. Keep qualityRegistrationPending and QualityAssessment untouched by schema processing.” “Add SummarySchemaCheck with a cascading ArticleCandidate foreign key. Store one latest row per unique (candidateId, pairHash).” id, candidateId, pairHash, rulesVersion — “Required. Version the shared rules. A rule change requires a new check before reuse” state — “PENDING, RUNNING, RETRY_WAIT, VALID, INVALID, SKIPPED or ERROR” runId, attempts — “Fresh run identity on explicit rerun. Count 0–3 persisted across restarts” dueAt, leaseToken, leaseExpiresAt — “Due time only for queued work. Token and expiry only for RUNNING. Index state with due and expiry separately” reasonCode, fieldPath — “Safe reason for INVALID, SKIPPED, ERROR and retry. Require path for INVALID. No user-controlled keys or values in diagnostics” createdAt, updatedAt, finishedAt — “Completion timestamp only for terminal results” “Persist registration on ArticleCandidate with a run token, attempts (integer 0–3, default 0), nullable due time, lease expiry, claim token and safe error code. Index pending work by due time and id. Terminal registration ERROR blocks consumption and automatic claims.”
- [X] T005 Validate packages/database/prisma/schema.prisma, deploy and check migration status on both isolated targets, run pnpm db:generate and verify default flags, unique keys, invalid state rejection, no historical checks and intact legacy data. Record results in specs/006-verify-content-quality/verification.md.

**Checkpoint** — Both stores and shared contracts agree before worker integration.

## Phase 3: User Story 1 - Check a generated pair (Priority: P1) 🎯 MVP

**Goal** — Decide VALID or INVALID without reading content outside the pair or calling AI.

**Independent test** — Compare the pure check and 004 wrapper on synthetic saved pairs with no source, provider, database or Redis.

### Controlled checks

- [X] T006 [US1] Create apps/workers/checks/summary-schema-check.ts and wire wk:schema:check in apps/workers/package.json and package.json using existing tsx and assertions. Provide a pure-only mode. Cover US1 scenarios 1–4, 0–3 points, each missing, extra, blank or wrong-type field, nulls, four points and a bad second detail. Assert first safe diagnostic, 004 parity, no input mutation and no content-based decisions.

### Implementation

- [X] T007 [P] [US1] Implement apps/workers/utils/helpers/summary-schema.helper.ts in contract order. Require nonblank summary and headline, exactly headline/context/points, string context allowing blanks, an array of zero to three exact label/detail objects with nonblank text. Reject coercion and report the first error with zero-based indexes and parent paths for extra keys. Never echo values.
- [X] T008 [P] [US1] Implement packages/database/src/services/summary-schema-hash.helper.ts for version recognition. “Hash canonical UTF-8 JSON of the exact stored summary and tldr with SHA-256. Sort object keys recursively, preserve array order, unexpected fields, nulls, types and whitespace. Exclude status, timestamps, approval, source and metadata. Treat stored missing nullable fields as null. Never duplicate article text in results.”
- [X] T009 [US1] Delegate isUsableGeneratedPair in apps/workers/agents/extracting/generation-result.validator.ts to T007. Preserve the type guard, 004 metadata rules, response handling and existing normalization. Keep the saved-pair path independent of AI imports.
- [X] T010 [US1] Run pnpm wk:schema:check --pure via apps/workers/checks/summary-schema-check.ts. Verify SC-001 and repeatability, add digest assertions for reordered keys, ordered arrays, nulls and malformed pairs. Record results in specs/006-verify-content-quality/verification.md.

**Checkpoint** — Offline MVP proves structural rules and version identity. Do not enable automatic processing yet.

## Phase 4: User Story 2 - Diagnose failures safely (Priority: P2)

**Goal** — Persist decisions, recover interrupted work, guard dependent reads and preserve paused quality work.

**Independent test** — Run a mixed batch twice against isolated stores. Restart during work, replace a pair and inspect version history and blocked reads. Confirm independent processing and unchanged approval.

### Controlled checks

- [X] T011 [US2] Extend apps/workers/checks/summary-schema-check.ts with isolated integration mode. Reject shared targets. Exercise US2 scenarios 1–5, generation rollback, missed registration, duplicate claims, expired leases, interrupted writes, historical requests, rule changes, every blocked state and a synthetic dependent reader. Include legacy queue pause and restart assertions. Automate both real CLI commands in pnpm wk:schema:check with a synthetic historical ID, listener readiness, bounded polling, JSON and exit assertions and finally cleanup per quickstart.md. Cover A → B → A and separate registration and validation budgets including restarts.

### Implementation

- [X] T012 [P] [US2] Implement registration and lookup in packages/database/src/services/summary-schema.service.ts with the shared Prisma client and T008. Lock and reread the candidate, converge concurrent requests, clear the pending flag only with durable registration, retain one latest result per pair version and expose history. Follow data-model.md eligibility rules including INVALID for missing generated values and SKIPPED for known non-generation. Fail safely for missing identity. Reserve registration attempts durably before work with guarded leases and independent backoff per data-model.md. Stop at ERROR after three attempts or a permanent fault. For returning A reuse matching VALID/INVALID, reopen SUPERSEDED or changed rules and keep ERROR manual.
- [X] T013 [P] [US2] Disable legacy requests in apps/workers/jobs/request-quality.job.ts and live evaluation in apps/workers/jobs/benchmark-quality.job.ts before provider initialization. Preserve offline reporting. Prevent old consumer startup or inference in apps/workers/queues/workers/quality.worker.ts and apps/workers/jobs/assess-quality.job.ts without consuming waiting jobs.
- [X] T014 [US2] Add atomic claims, terminal saves and recovery to packages/database/src/services/summary-schema.service.ts. Use database time, fresh run and lease tokens, 60-second leases, at most three attempts across restarts and 5 then 30 second delays. Count expired leases, reject late writes under candidate then check locks and handle SUPERSEDED per data-model.md. Keep ERROR until explicit rerun and never auto-retry INVALID. Add indexed registration, expiry and due-work queries with cursor wraparound.
- [X] T015 [US2] Implement a consistent guarded read and dependent write precondition in packages/database/src/services/summary-schema.service.ts. Require current eligible identity, active rules, no pending registration and VALID. Return only the exact snapshot plus check ID or a safe blocked reason. Keep independent jobs and 005 reads unchanged. Block registration ERROR as well as pending work.
- [X] T016 [US2] Implement apps/workers/jobs/check-summary-schema.job.ts using T007 and T012–T015. Validate outside claim transactions, classify transient and permanent failures, handle unreadable input without inventing versions, redact logs and continue independent work. Expose immediate registration plus non-overlapping startup and 60-second sweeps capped at 100 registrations and 100 due checks each. Recover expired claims and close timers safely. Recover expired registration claims, exclude exhausted registrations and never reset either budget on restart.
- [X] T017 [P] [US2] Replace new quality registration writes in packages/database/src/services/summary-source.service.ts with schemaRegistrationPending on winning generated writes only. In apps/workers/jobs/meta-data-extracting.job.ts replace quality dispatch with post-commit schema registration. Leave flags recoverable on failure, preserve generation success and never touch old quality flags. Initialize the registration run and counters with the winning write.
- [X] T018 [P] [US2] Wire T016 once per process through apps/workers/index.ts and apps/workers/queues/queue-listener.ts. Remove quality listener and sweep startup. Keep schema recovery independent of AI credentials and provider imports, preserve 004 and embedding guards and await shutdown.
- [X] T019 [P] [US2] Implement apps/workers/jobs/request-summary-schema.job.ts and wire wk:schema:request and wk:schema:status in apps/workers/package.json and package.json. Enforce one candidate ID, explicit rerun after ERROR, read-only history, structured output and exit codes per contracts/worker.md. Close connections on every exit. Expose stage-specific attempts and registration ERROR without a check ID. Restart only the failed stage on explicit request.
- [X] T020 [US2] Run pnpm wk:schema:check once with both CLI commands automated per specs/006-verify-content-quality/quickstart.md. Assert the harness repeats the same ID and covers unknown IDs, invalid arguments, third-attempt success and exhaustion without a fourth attempt, registration recovery and history after replacement. Verify SC-002–004 including no leaked text, AI requests or publication changes. Record evidence in specs/006-verify-content-quality/verification.md.

**Checkpoint** — Controlled checks demonstrate safe recovery and current-only consumption.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T021 Document new commands, eligibility, retry limits and safe cutover in README.md. Align specs/006-verify-content-quality/quickstart.md with actual scripts. Include global article-quality pause, active job settlement, retirement of legacy producers and recovery, migration order and rollback without automatic resumption.
- [X] T022 Rehearse cutover and rollback only in disposable infrastructure per specs/006-verify-content-quality/quickstart.md. Restart twice, verify waiting IDs and legacy results survive, AI paths remain disabled and fresh generation triggers schema checks only. Reuse T020 evidence, run focused TypeScript, Prisma and whitespace checks, record SC-001–004 and constitution review in specs/006-verify-content-quality/verification.md and clean up only test resources.

## Dependencies & Execution Order

T001 → T002 → (T003 + T004) → T005 → US1 → US2 → T021 → T022. US2 integrates the checker and digest from US1. Complete checks before rollout. Serialize changes to shared manifests, the database service and verification notes.

## Parallel Examples

| Story | Ready together | Join |
| --- | --- | --- |
| US1 | After T006 run T007 validation and T008 identity | T009 then T010 |
| US2 | After T011 run T012 registration and T013 legacy guards | T014 through T016 |
| US2 | After T016 run T017 producer, T018 lifecycle and T019 operator commands | T020 |

## Implementation Strategy

### MVP First

Complete T001–T010 to prove the saved-pair rules without changing live behavior.

### Incremental Delivery

Complete persistence and recovery before integrating entry points. Rehearse cutover after both stories pass. Keep automated checks separately reviewable.

## Notes

No provider traffic, benchmark runs, production queue operations or changes to reader or admin access during verification.

## Phase 6: Convergence

- [X] T023 [US2] Reserve registration from minimal identity and ownership fields before reading Summary or TL;DR in packages/database/src/services/summary-schema.service.ts. Remove the pre-claim pair read from the operator retry path in apps/workers/jobs/check-summary-schema.job.ts. When storage can persist a reservation, count pair-read failures across restarts, stop permanent failures immediately and transient failures after three attempts, and leave exhausted work for explicit retry. Preserve the separate validation budget and test a failing pair alongside a healthy one per FR-005, US2/AC2 and SC-003 (partial)
- [X] T024 [US2] Recover already scheduled checks whose rulesVersion changed in packages/database/src/services/summary-schema.service.ts and apps/workers/jobs/check-summary-schema.job.ts. For the still-current eligible pair, replace obsolete pending, retrying or interrupted work with one fresh run under active rules. Reject late owners, preserve manual-only ERROR and avoid historical backfill. Test a restart with stale rules and no new generation or operator request per FR-006 and T012 (partial)
- [X] T025 [US2] Enforce one validation budget in apps/workers/jobs/check-summary-schema.job.ts across newly recovered registrations and already due checks. Preserve immediate post-commit handling outside sweeps and avoid starving older work. Verify a mixed backlog of 100 registrations and 100 existing due checks never starts more than 100 validations per pass and drains across later sweeps per plan: Performance and T016 (contradicts)
- [X] T026 [US2] Extend apps/workers/checks/summary-schema-storage.check.ts under pnpm wk:schema:check to assert blocked dependent reads for every non-VALID state, a rolled-back 004 transaction leaving no new work, and a paused synthetic article-quality job surviving listener restarts without consumption or new AI dispatch. Use disposable targets only, clean up on failure and record the rerun in specs/006-verify-content-quality/verification.md per T011, FR-008, FR-009 and SC-003 (partial)
