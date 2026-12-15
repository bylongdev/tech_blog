# Tasks: Verify Summary and TL;DR Quality

**Input** — [Spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [worker contract](contracts/worker.md), [benchmark contract](contracts/benchmark.md) and [quickstart](quickstart.md).

## Format: `[ID] [P?] [Story] Description`

[P] marks independent files within the ready groups below. Keep automated checks separately reviewable. Record redacted results only.

## Path Conventions

Paths are relative to the repository root. Limit changes to workers, supporting persistence, shared types, scripts and documentation. No backend, frontend or approval changes.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Confirm the dedicated codex/006-verify-content-quality branch before implementation and the 006 selection in .specify/feature.json. Preserve the existing spec and plan. Record the baseline and verification scope in specs/006-verify-content-quality/verification.md.
- [X] T002 Prepare disposable PostgreSQL and Redis using docker-compose.yml and specs/006-verify-content-quality/quickstart.md. Verify isolated ports and targets, capture an existing 005 candidate with approval and a historical unapproved pair, and prepare a separate fresh database. Disable live ingestion and provider calls during controlled checks.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 [P] Add packages/shared/DTO/quality-assessment.dto.ts and export from packages/shared/index.ts. Define separate input, raw evaluation, validated result, finding, reason and ID-only delivery types. Pin an immutable rubric version covering model, instructions, schema, weights and thresholds. Keep processing, publication and editorial outcomes distinct.
- [X] T004 [P] Add QualityAssessment in packages/database/prisma/schema.prisma and packages/database/prisma/migrations/20261215010000_quality_assessment/migration.sql with cascading candidate FK, no backfill, lifecycle PENDING, IN_FLIGHT, RETRY_WAIT, COMPLETED, ERROR, SKIPPED and STALE. Enforce id, candidateId, inputHash, rubricVersion — “Opaque primary key. Unique (candidateId, inputHash, rubricVersion). All required.” origin, state — “AUTO or OPERATOR. Required lifecycle state below. Index (state, nextAttemptAt) and (state, leaseExpiresAt).” Add ArticleCandidate.qualityRegistrationPending and its index per data-model.md, required with default false.
- [X] T005 Complete the same forward migration in packages/database/prisma/migrations/20261215010000_quality_assessment/migration.sql and align packages/database/prisma/schema.prisma with state-dependent constraints. attempts, nextAttemptAt — “Integer 0–3 initially 0. A due time is required for queued work. Duplicates cannot reset attempts.” leaseToken, leaseExpiresAt — “Both present only during IN_FLIGHT. Use the database clock and a fresh token per claim.” result, outcome, completedAt — “All present only for COMPLETED. Validated JSON holds both six-dimension cards, totals in hundredths, findings and language decision. Outcome is PASSED, NEEDS_REVIEW or FAILED.” reasonCode, createdAt, updatedAt — “Bounded reason for retry, error, skip or stale state. Required timestamps. No raw provider errors or article copies.”
- [X] T006 Implement a single canonical SHA-256 helper in packages/database/src/services/quality-input-hash.helper.ts using the exact fixed-order UTF-8 fields in specs/006-verify-content-quality/data-model.md. Preserve nulls, body origin and ordered TL;DR points, including stable handling of malformed historical values. Exclude timestamps, approval and unrelated processing changes. Exclude the registration flag.
- [X] T007 Validate packages/database/prisma/schema.prisma, deploy and check migration status on both disposable targets and run pnpm db:generate. Verify uniqueness, invalid state rejection, zero automatic historical work and unchanged 005 data in specs/006-verify-content-quality/verification.md. Verify existing flags default false.

**Checkpoint** — Fresh and upgraded storage agree. Both worker entry paths can share the same identity rules.

## Phase 3: User Story 1 - Assess both texts against the source (Priority: P1) 🎯 MVP

**Goal** — One evaluator request returns two independently scored texts and a deterministic decision (FR-001 through FR-007).

**Independent test** — Feed a recording evaluator a verified source and pair. Assert one request, two complete cards, correct reason evidence and exact threshold decisions without Redis or paid traffic.

### Verification and implementation

- [X] T008 [US1] Create apps/workers/checks/quality-check.ts and wire wk:quality:check through apps/workers/package.json and package.json. Use existing tsx and assertions, refuse shared targets and block live calls. Cover US1 scenarios 1–4, hard failures above 85, conflicting texts, unknown language, permitted headline equality, source instructions, invalid scores and missing evidence. Check 84.99 and 69.99 directly and 84.95 and 69.95 with reachable cards.
- [X] T009 [P] [US1] Write apps/workers/agents/prompts/quality-assessment.prompt.ts per FR-003–005. Separate untrusted data from instructions. Include all six dimensions, format-specific expectations, original language, technical terms, short sources, reading-time guidance, all hard failures and actionable evidence. Exclude metadata grading and publication decisions.
- [X] T010 [P] [US1] Extend apps/workers/agents/lib/openai/openai.client.ts with optional quality-only request controls. Set maxRetries to zero and timeout to 60 seconds for evaluation, preserving 004 defaults. Distinguish explicit refusals before incomplete or empty output and expose safe failure categories.
- [X] T011 [P] [US1] Define the closed response schema and runtime checks in apps/workers/agents/quality/quality-result.validator.ts per specs/006-verify-content-quality/contracts/worker.md. Require two exact sets of six integer scores in [0,100], MATCH, INDETERMINATE or MISMATCH and validated findings. Check target, point bounds, code, reason, evidence location or absent support and language consistency. Reject extra fields, model totals and verdicts.
- [X] T012 [P] [US1] Implement apps/workers/services/quality/quality-scoring.service.ts with integer weights 30/25/15/15/10/5 in rubric order. Hard failures or either total below 7000 win over review. Otherwise indeterminate language or either total below 8500 requires review. Require grounded reasons for each deficient text or uncertainty, reject incomplete results and retain both totals in hundredths.
- [X] T013 [US1] Compose T009–T012 in apps/workers/agents/quality/quality-assessment.agent.ts and apps/workers/services/quality/quality-evaluation.service.ts. Reuse the existing OpenAIClient and 004 model baseline. Send title, verified body and pair once per attempt, no labels or private context. Refuse silent truncation. Return validated evidence to the scoring service and expose the same evaluation path to the benchmark.
- [X] T014 [US1] Run pnpm wk:quality:check for US1 and record boundary scores, exact call counts and actionable non-pass reasons for SC-004 in specs/006-verify-content-quality/verification.md. Confirm a valid negative outcome never triggers regeneration or rescoring.

**Checkpoint** — Demonstrate joint scoring independently. Automatic dispatch remains disabled until US2.

## Phase 4: User Story 2 - Preserve trustworthy results across processing (Priority: P1)

**Goal** — Persist and recover assessment work without duplicating calls, accepting stale decisions or changing publication (FR-001, FR-007–009, FR-011–012).

**Independent test** — Use controlled responses and isolated stores. Interleave a new pair, historical requests, crashes and redelivery. Confirm at most three calls, one current result and unchanged article and approval fields.

### Verification and implementation

- [X] T015 [US2] Extend apps/workers/checks/quality-check.ts for US2 scenarios 1–6 with synthetic 003–005 inputs, provider call recording, concurrent claims, interrupted commits, Redis loss and restart. Include an independent successful candidate and a historical ID for the quickstart. Snapshot source, status, approval and visibility before and after assessment. Inject post-commit registration failure and race recovery with replacement and immediate registration per US2 scenario 7.
- [X] T016 [P] [US2] Implement registration and current-result lookup in packages/database/src/services/quality-assessment.service.ts. Lock candidate and raw source consistently, use T006 and the pinned rubric, reuse identical results and converge concurrent requests. Return explicit missing-ID errors, bounded skips and existing terminal errors. Follow the STALE reactivation restriction in specs/006-verify-content-quality/data-model.md. For AUTO, lock and reread flagged candidates and clear the flag atomically with registration in a separate post-commit transaction.
- [X] T017 [P] [US2] Build apps/workers/queues/quality.queue.ts with existing Redis connection conventions. Publish only assessmentId on article-quality/assess. Use deterministic colon-free IDs per reservation, one delivery attempt, removable finished jobs, bounded publication failures and explicit cleanup.
- [X] T018 [US2] Add guarded transitions in packages/database/src/services/quality-assessment.service.ts. Reserve attempts before calls with a fresh 120-second database-clock lease. Recheck input, rubric, token, count and live ownership at final mutation. Store all result fields atomically. Reject stale or losing completions. Expired uncertain calls become ERROR with UNKNOWN_COMPLETION. Resolve ambiguous commits by rereading identity and retrying only the same valid save while owned. Expose ordered due-work lookup, conditional dispatch backoff and lease expiry operations for T022. Expose bounded flagged-candidate lookup with a rotating cursor.
- [X] T019 [US2] Integrate apps/workers/jobs/assess-quality.job.ts with T013 and T018. Reuse apps/workers/utils/helpers/prepare-summary-input.helper.ts and the 004 pair rules before reservation. Skip missing evidence, unusable pairs and terminal non-generation with zero calls. Preserve eligible later processing states. Keep inference outside transactions. Persist retry eligibility only for transient service failures or invalid format at 5 then 30 seconds, respecting longer provider delays. Stop after three total calls across deliveries. Never retry valid outcomes, refusal, permanent faults, unknown completion or storage failure through AI.
- [X] T020 [P] [US2] Set qualityRegistrationPending with the winning 004 pair in packages/database/src/services/summary-source.service.ts. In apps/workers/jobs/meta-data-extracting.job.ts invoke T016 after commit then dispatch via T017. Isolate registration and dispatch failures from generation and retain recoverable work. No new flag on rollback, skip or failure.
- [X] T021 [P] [US2] Add apps/workers/jobs/request-quality.job.ts and wk:quality:request scripts in apps/workers/package.json and package.json. Accept one --candidate-id only, validate AI mode, reuse T016 and T017, return ID/state or a safe error and close clients. Never scan historical candidates.
- [X] T022 [P] [US2] Add apps/workers/queues/workers/quality.worker.ts and wire apps/workers/queues/queue-listener.ts and apps/workers/index.ts. Validate job shape, enabled configuration and standalone RSS-only behavior. Use concurrency one, independent startup and 60-second non-overlapping recovery sweeps of 100 due IDs ordered by due time and ID. Finalize expired reservations, back off failed publications, isolate errors, redact diagnostics and close timers and clients. Recover flagged candidates independently per contracts/worker.md.
- [X] T023 [US2] Run apps/workers/checks/quality-check.ts through pnpm wk:quality:check and repeat the historical request twice with consumption paused per specs/006-verify-content-quality/quickstart.md. Verify zero automatic historical dispatch, one manual identity, restart-safe limits including timeout then malformed then valid FAILED, no fourth request on exhaustion, no stale writes and SC-005/SC-006. Record outcomes in specs/006-verify-content-quality/verification.md. Verify flag survival, one recovered assessment, no lost replacement flag and no repeated generation.

**Checkpoint** — Both P1 stories work together using controlled evidence. Editorial accuracy remains unmeasured.

## Phase 5: User Story 3 - Measure reviewer agreement (Priority: P2)

**Goal** — Quantify performance against blinded human judgments (FR-010, SC-001–004).

**Independent test** — Run validation and reporting offline against fixed cases. Reject missing evidence and reproduce exact ratios without a provider call.

### Verification and implementation

- [X] T024 [US3] Extend apps/workers/checks/quality-check.ts with offline fixtures for 19/20 detections, 1/20 false passes and 34/40 agreement, then change each by one to fail. Exercise duplicates, unmatched claims, changed inputs, missing outcomes, empty denominators, calibration overlap, withheld labels and repeated reporting without AI. Test missing and invalid calibration manifests, rewritten pairs, explicit MISSED versus absent decisions and failed or missing human reason reviews.
- [X] T025 [P] [US3] Implement apps/workers/services/quality/benchmark-input.service.ts per specs/006-verify-content-quality/contracts/benchmark.md. Load private cases.jsonl and labels.jsonl from QUALITY_BENCHMARK_DIR, validate 40 unique pairs, human split 20/10/10 and at least 20 distinct inserted defects across FAILED pairs covering both formats. Require varied languages, lengths, article types and borderline examples. Exclude calibration variants and freeze input, label, model and rubric identities before evaluation. Require and freeze calibration.jsonl, reject source ID or normalized body hash overlap before calls.
- [X] T026 [P] [US3] Implement apps/workers/services/quality/benchmark-report.service.ts for human matches.jsonl adjudication. Match each defect once to the correct claim and error. Report exact counts, percentages, disagreement IDs and operational failures. Use all 20 human non-passes and all 40 pairs as denominators. Count missing decisions as disagreements and block certification on incomplete or inconsistent evidence. Require explicit MATCHED or MISSED for every defect. Compute SC-004 using reasons.jsonl human reviews of every predicted non-pass per contracts/benchmark.md.
- [X] T027 [US3] Wire wk:quality:benchmark validate, evaluate and report in apps/workers/jobs/benchmark-quality.job.ts, apps/workers/package.json and package.json. Only explicit evaluate may call AI. Reuse T013 and the retry policy with durable per-case attempt counts, isolated blinded inputs and resumable private results. Never modify publication data, reveal labels to the evaluator or rerun completed cases. Enforce T025 checks on evaluate and resume.
- [X] T028 [US3] Verify offline benchmark scenarios with pnpm wk:quality:check and specs/006-verify-content-quality/contracts/benchmark.md. Record arithmetic and rejected cases separately from human results in specs/006-verify-content-quality/verification.md.

**Checkpoint** — Offline reporting is reproducible. Controlled checks cannot certify model performance.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T029 Document worker commands, configuration, operator failures, safe cutover, draining old writers, pending recovery and rollback reconciliation in README.md. Align specs/006-verify-content-quality/quickstart.md with actual scripts and keep benchmark material outside version control.
- [X] T030 Run the focused worker type check and Prisma checks from specs/006-verify-content-quality/quickstart.md, reuse unchanged phase evidence, verify unaffected 003–005 behavior, check whitespace and clean up only disposable services. Record any failures and SC-004–006 evidence in specs/006-verify-content-quality/verification.md.
- [ ] T031 Validate the frozen human reference set, explicitly evaluate and run the adjudicated report per specs/006-verify-content-quality/contracts/benchmark.md. Record redacted SC-001–006 counts in specs/006-verify-content-quality/verification.md. Require detection ≥95%, false passes ≤5%, agreement ≥85%, 100% actionable non-passes and zero incorrect operational passes or publication changes. Leave this task open if human labels, adjudication or authorized provider access are unavailable. Never claim certification from simulated results. Obtain explicit defect decisions and human actionability reviews before certification.

- [X] T032 Add an offline regression in apps/workers/checks/quality-claims.check.ts for the t031-40 false pass and a corrected pair. Verify one recording-client call per assessment, hard-failure precedence at the original scores, and handling of missing or inconclusive claim evidence.
- [X] T033 Extend the offline regression for numbered source citations, paraphrased claim descriptions and structurally separate pair contradictions. Verify exact source-offset reconstruction and rejection of unknown passage IDs.
- [X] T034 Add offline essential-coverage regressions for t031-21 and t031-27. Verify independent coverage for both texts, grounded omission findings, blocking PASSED above 85, hard-failure precedence and single-call evaluation.
- [X] T035 Extend the t031-21 and t031-27 offline regressions for a shared source-first checklist. Verify that PRESENT cannot borrow a field from the other output or cite an excerpt absent from the selected field. Verify that required omissions still block a pass and optional detail can be omitted.

## Dependencies & Execution Order

### Phase Dependencies

T001 → T002 → (T003 and T004) → T005–T007 → US1 → US2 → US3 → T029–T031. T005 follows T004. T006 needs the shared contract. T007 closes the foundation.

### User Story Dependencies

US1 works with controlled inputs. US2 requires the US1 evaluation path. US3 reporting can run offline, with evaluation reusing US1 and the durable retry rules from US2. Human adjudication follows frozen evaluation only.

### Within Each User Story

Prepare verification first. Run each parallel group after its predecessors, then integrate and record evidence. Serialize edits to the same file, especially package scripts, checks and verification notes.

## Parallel Examples

| Story | Ready work | Join |
| --- | --- | --- |
| US1 | After T008, T009 prompt, T010 client, T011 validation and T012 scoring | T013 then T014 |
| US2 | After T015, T016 registration and T017 producer. After T019, T020 automatic dispatch, T021 manual entry and T022 consumer | T023 |
| US3 | After T024, T025 input validation and T026 reporting | T027 then T028 |

## Implementation Strategy

### MVP First

T001–T014 demonstrate scoring with controlled inputs. Complete T015–T023 before enabling automatic assessment. Existing approval remains independent of every outcome.

### Incremental Delivery

Prove offline benchmark calculations before any paid evaluation. Finish operational documentation and controlled validation before T031. Keep human acceptance pending until the complete frozen run passes.

## Notes

Do not commit private articles, labels, provider responses, credentials or production logs. The program uses existing workspace tools and the existing AI client.
