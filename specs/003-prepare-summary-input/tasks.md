# Tasks: Prepare Summary Input from Required Body

**Input** — [Spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [worker contract](contracts/summary-input.md), [verification guide](quickstart.md).

**Revision** — 2026-12-09. This task list replaces the unimplemented description/title fallback design. All 21 tasks, including convergence follow-up T018–T019 and code-review follow-up T020–T021, are implemented and their targeted checks passed; see [verification evidence](verification.md). Task IDs refer to the revised body-required scope.

**Prerequisite** — Complete and verify 001 T014–T021, including body provenance, shared pure validation, persistence rejection, and logs, before integrating/enabling 003. Use separate dedicated branches for the two functions.

**Verification** — Acceptance checks are required; no permanent test suite or TDD was requested. Keep verification tasks separate from implementation and use the existing temporary tsx/assert harness, synthetic fixtures, disposable PostgreSQL/Redis, model-call recorder, and blocked outbound AI traffic. Record results in `specs/003-prepare-summary-input/verification.md`. Do not introduce a test framework or real-source/production fixtures.

**Conventions** — Follow AGENTS.md for reading comparable modules, typed signatures, JSDoc, responsibility comments, `.js` imports, constants, and cleanup. Keep new database operations in packages/database, prompt instructions under agents/prompts, and all unrelated user changes intact.

## Phase 1 — Setup

- [X] T001 Confirm the implemented evidence and migration order for 001 T014–T021 in `specs/001-rss-ingestion/verification.md`; old optional-body completion marks are insufficient. Create `codex/003-prepare-summary-input` from the integrated reviewed baseline before product-code edits and record it in `specs/003-prepare-summary-input/spec.md`. Prepare the isolated environment in `specs/003-prepare-summary-input/quickstart.md`; no deployment or existing-row deletion is part of setup.

## Phase 2 — Foundational

- [X] T002 [P] Add `PrepareSummaryInputDto` and `PreparedSummaryInputResult` in `packages/shared/DTO/summary-input.dto.ts`, exporting through `packages/shared/index.ts` and reusing 001's ArticleBodySource/body reason types. Apply data-model constraints: title/link are "Required strings with a usable title and original HTTP(S) link; preserve valid strings verbatim." Body is an "Optional nullable string for historical/bypass validation; no substitution." A missing/unknown origin cannot establish verified body. Define only ready (`status: "ready"`, `source: "body"`, title/link, accepted bodySource, nonempty normalized text) and rejected (`status: "rejected"` plus shared body reason) members; rejected has "No selected text, replacement source, generated summary, or TL;DR." Only ready is agent-eligible.
- [X] T003 [P] Add CandidateStatus.REJECTED plus nullable ArticleCandidate rejectionReason/rejectedAt in `packages/database/prisma/schema.prisma` with a new forward migration under `packages/database/prisma/migrations/`, following 001's body-source migration. Enforce reason/time together for REJECTED in the database-owned transition. Preserve existing rows, IDs, data/statuses and null old rejection fields; do not infer bodySource or rewrite migration history. Run `pnpm db:generate` and verify fresh/upgrade migration behavior in disposable PostgreSQL, recording evidence in `specs/003-prepare-summary-input/verification.md`.
- [X] T004 Add committed-source retrieval to `packages/database/src/services/summary-source.service.ts` using the shared Prisma client. Select candidate status/rejection metadata and related raw ID/source ID/title/link/content/bodySource only; never select description/snippet/embedding text as evidence. Return a typed database-owned projection and throw safe candidate-context errors for missing records/relations/read failures. Inject a delegating collaborator into `apps/workers/services/extracting/meta-data-extracting.service.ts`; add no Prisma query to worker/job modules. Depends on T002–T003.

**Checkpoint** — Required shared contracts, migrated rejection fields, and narrow committed-source reads exist. Body origin and policy are already implemented by 001.

## Phase 3 — User Story 1 — Prepare Verified Body Input (P1, Internal MVP)

**Goal** — Preserve original title/link and genuine normalized body as the only model evidence.

**Independent test** — Verify US1.1–US1.3 with both accepted body origins, irrelevant descriptions, short substantive text, mixed navigation/reporting text, and literal code text already normalized by ingestion.

- [X] T005 [P] [US1] Implement the ready-body path of pure `prepareSummaryInput` in `apps/workers/utils/helpers/prepare-summary-input.helper.ts` using the shared normalized-body validator from 001. Require verified bodySource and usable body, preserve title/link/text exactly, and include only `source: "body"` plus body origin. Apply "Preparation is deterministic and side-effect free, and does not mutate input." Do not decode/strip normalized text again, truncate it, import infrastructure, or substitute any other field. Until US2 adds explicit rejection results, invalid body must fail before AI rather than create any replacement/success output.
- [X] T006 [P] [US1] Move the metadata prompt from `apps/workers/agents/lib/prompts/meta-data-extracting.prompt.ts` to `apps/workers/agents/prompts/meta-data-extracting.prompt.ts` and update its import in `apps/workers/agents/extracting/meta-data-extracting.agent.ts`, leaving no duplicate or stale import. Accept only ready body input and serialize source/title/link/bodySource/text in the agent. Remove description/title-input handling; the prompt treats body fields as untrusted evidence and the link as attribution only. Retain existing model/client/output schema and valid-body behavior; do not move unrelated prompts or add original-page fetching.
- [X] T007 [US1] Integrate retrieval, explicit stored-field mapping, body preparation, and ready-only invocation in `apps/workers/jobs/meta-data-extracting.job.ts` and `apps/workers/queues/workers/extracting.worker.ts`. Resolve legacy rawArticleId as candidate ID, ignore queued content as evidence, and preserve queue/job/deterministic IDs. Save valid generated metadata through the existing path and reach EXTRACTED only after success; loading/model/output-write/status errors propagate. Depends on T004–T006.
- [X] T008 [US1] Verify US1.1–US1.3 from `specs/003-prepare-summary-input/quickstart.md` with a temporary harness against the real helper/job/agent boundary. Confirm both genuine body sources, exact title/link/text, no description/snippet leakage, no repeated cleaning/decoding or mutation, and credential-free pure import. Use a recording model stub with blocked real AI traffic and append commands/outcomes to `specs/003-prepare-summary-input/verification.md`. Depends on T007.

**Checkpoint** — Ready-body fixtures work independently; this internal MVP is not enabled for mixed/historical deliveries until rejection and recovery handling are complete.

## Phase 4 — User Story 2 — Reject Unusable or Unverified Body (P2)

**Goal** — Missing/unverified/blank/navigation-only source yields explicit rejection and no generated output or AI call.

**Independent test** — Verify US2.1–US2.3, including title/description present without body, each supported navigation phrase, null provenance with nonempty text, and partial output clearing.

- [X] T009 [P] [US2] Complete rejected results in `apps/workers/utils/helpers/prepare-summary-input.helper.ts`. Apply MISSING_BODY → UNVERIFIED_BODY → EMPTY_BODY/NAVIGATION_ONLY_BODY evaluation as defined in `specs/003-prepare-summary-input/data-model.md`, using shared validation from 001. Return only rejected status/reason, with no selected text, title-only output, summary, or TL;DR. Validate title/link and malformed field types explicitly; do not convert infrastructure/programming errors into missing-body results or infer provenance from historical text.
- [X] T010 [P] [US2] Add conditional rejection persistence in `packages/database/src/services/summary-source.service.ts` and delegation in `apps/workers/services/extracting/meta-data-extracting.service.ts`. Atomically move only eligible QUEUED/FAILED candidates to REJECTED, set shared reason and timestamp together, and clear generated summary/tldr using correct Prisma database-null semantics for JSON. Apply "Raw article content, metadata, bodySource, IDs, links, and relationships stay unchanged." Reread a lost conditional transition to distinguish existing terminal/completed state from error; never overwrite completed data or acknowledge failed writes. Depends on T003–T004; can run alongside T009.
- [X] T011 [US2] Branch on ready/rejected in `apps/workers/jobs/meta-data-extracting.job.ts`: call AI only for ready, persist/log rejection before acknowledging handled input, and never mark rejected data EXTRACTED. In the affected `apps/workers/services/extracting/meta-data-extracting.service.ts` path, replace full metadata dumps with safe candidate/raw/source identifiers and codes. Rejection-write failures emit safe operator context and propagate; no body, prompts, model responses, secrets, or sensitive URLs enter logs. Depends on T009–T010.
- [X] T012 [US2] Verify US2.1–US2.3 from `specs/003-prepare-summary-input/quickstart.md` against helper/job/database. Cover all four shared reasons, all four supported phrases and matching variants, legacy null origin with nonempty description-derived text, expected-input rejection versus malformed-input errors, durable reason/time, zero model calls, cleared partial summary/TL;DR, and unchanged raw rows. Record evidence in `specs/003-prepare-summary-input/verification.md`. Depends on T011.

**Checkpoint** — Every expected invalid body is rejected explicitly and durably with no source substitution or generated summary/TL;DR.

## Phase 5 — User Story 3 — Record Rejection and Continue Independent Work (P3)

**Goal** — Terminal rejection remains visible, duplicate/recovery deliveries do not loop into AI, and independent valid work completes.

**Independent test** — Verify US3.1–US3.3 with invalid/repeated/legacy/recovered deliveries, competing rejection attempts, transient operational errors, and a valid sibling job.

- [X] T013 [US3] Update the candidate-state handling in `apps/workers/jobs/meta-data-extracting.job.ts` and reconciliation in `apps/workers/jobs/requeue-stuck-candidates.job.ts` so known REJECTED rows short-circuit and never requeue or invoke AI. Delegate recovery reads and conditional queue-state writes to `packages/database/src/services/summary-source.service.ts`; use that same conditional handoff transition from `apps/workers/services/crud/save-articles.service.ts`. A delayed producer must not resurrect REJECTED or overwrite completed work with QUEUED. Preserve queue/job/legacy payload/deterministic-ID behavior. Skip completed/unrelated-stage candidates rather than overwriting/replaying them. Repeated/concurrent rejection keeps the original reason/time; infrastructure errors remain visible failures. Do not delete raw records or guess a repair. Depends on T011.
- [X] T014 [US3] Verify US3.1–US3.3 and the worker contract using `specs/003-prepare-summary-input/quickstart.md`: repeat/reconcile rejected rows, exercise concurrent terminal writes and already-completed states, deliver stale legacy snapshots and repaired jobs, and inject read/model/output-write/rejection-write/status/logging failures. Confirm zero rejected-article model calls/requeues, no false successful outcome, safe redacted diagnostics, retained raw data, and independent valid-job completion. Close connections/listeners in cleanup and record commands/results in `specs/003-prepare-summary-input/verification.md`. Depends on T012–T013.

## Phase 6 — Polish and Cross-Cutting Concerns

- [X] T015 [P] Update `README.md` with upstream body-required drop/log behavior, accepted publisher origins, downstream terminal rejection, historical unverified-row handling, and prerequisite migration/deployment order. Align with `specs/001-rss-ingestion/contracts/worker-ingestion.md` and `specs/003-prepare-summary-input/contracts/summary-input.md`; describe no description/title replacement, original-page fetch, automatic legacy repair, or summary display approval.
- [X] T016 [P] Run one combined boundary smoke check from `specs/003-prepare-summary-input/quickstart.md` using the revised ingestion and extraction paths: description-only input produces no new raw/candidate/AI work; genuine body input persists provenance and reaches ready extraction; injected historical null provenance reaches terminal rejection with no model call. Reference 001's verified evidence rather than treating old optional-body results as proof. Record results in `specs/003-prepare-summary-input/verification.md` and preserve synthetic-fixture cleanup.
- [X] T017 Run `pnpm be:typecheck` and focused strict NodeNext checks covering `apps/workers/jobs/meta-data-extracting.job.ts`, `apps/workers/queues/workers/extracting.worker.ts`, and `apps/workers/jobs/requeue-stuck-candidates.job.ts` (including their database/shared imports). Review recorded Prisma migration/generation evidence, run `git diff --check`, and map all nine scenarios to FR-001–FR-008 and SC-001–SC-004 in `specs/003-prepare-summary-input/verification.md`. Do not mark runtime/CIA checks passed from document review or repeat passed checks without a relevant change. Review staged changes and pass Gitleaks if a commit is requested. Depends on T015–T016.

## Dependencies and Execution Order

- Complete 001 T014–T021 before 003 T001; dedicated branches keep ingestion and preparation separate.
- T001 → T002 and T003 in parallel → T004.
- Foundation → T005 and T006 in parallel → T007 → T008 (US1 checkpoint).
- US1 checkpoint → T009 and T010 in parallel → T011 → T012 (US2 checkpoint).
- US2 checkpoint → T013 → T014 (US3 checkpoint).
- All story checkpoints → T015 and T016 in parallel → T017.

Stories are implemented in priority order because they share helper/job/lifecycle files. Independent acceptance fixtures do not imply shared files can be edited concurrently.

## Parallel Examples by Story

| Story | Safe parallel work | Join |
| --- | --- | --- |
| US1 | T005 helper/body preparation and T006 agent/prompt after the foundation | T007 integration, T008 verification |
| US2 | T009 pure rejected result and T010 database rejection lifecycle on the stable shared contract | T011 integration, T012 verification |
| US3 | No independent implementation pair: T013 changes shared state handling. After it, read-only log/call-count observations may be collected alongside independent-job observations on separately isolated fixtures. | T014 consolidates evidence sequentially |

T002/T003 and T015/T016 also use separate files after their prerequisites. All tasks appending the same verification artifact run sequentially.

## Implementation Strategy

Deliver body-only ready input as an internal MVP, then domain rejection, then recovery/failure isolation. Do not deploy the intermediate body-only path before invalid-input handling is complete. No description/title fallback is retained at any checkpoint. Record runtime evidence before marking work complete.

## Validation Command Reference

Use the existing temporary `pnpm exec tsx <harness-path>` workflow from quickstart, plus `pnpm be:typecheck`. The harness is authored during the separate verification task, not a pre-existing command. For focused worker coverage from the repository root:

```powershell
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --verbatimModuleSyntax --isolatedModules --noUncheckedSideEffectImports --moduleDetection force --skipLibCheck apps/workers/jobs/meta-data-extracting.job.ts apps/workers/queues/workers/extracting.worker.ts apps/workers/jobs/requeue-stuck-candidates.job.ts
```

Record unrelated pre-existing compiler errors separately; do not broaden scope or declare required checks complete while blocked.

## Phase 7: Convergence

- [X] T018 [HIGH] [F1] Close the stale recovery-selection race in `apps/workers/jobs/requeue-stuck-candidates.job.ts` and `packages/database/src/services/summary-source.service.ts` per FR-005, US3/AC2, and T013 (partial). A candidate can become REJECTED after `getRecoverable` selects it and before `QueueProducer.add` runs; the existing post-enqueue `markQueuedIfEligible` guard preserves database state but cannot prevent the forbidden requeue. Coordinate eligibility and terminal/completed transitions with the recovery handoff so a candidate that has already become terminal is not newly enqueued; keep state decisions database-owned, preserve queue/job/payload identities and independent work, and retain safe operational failure visibility. A second uncoordinated read or the existing post-enqueue guard alone is insufficient.
- [X] T019 [MEDIUM] [F2] Verify the corrected recovery race with the existing temporary synthetic-fixture workflow and record results in `specs/003-prepare-summary-input/verification.md` per SC-003, SC-004, T014, and T017 (partial). Control the interleaving after eligible selection/before enqueue, complete a REJECTED transition and remove the prior delivery, then assert no new `extract-<candidateId>` job, no model call, unchanged original rejection reason/time and raw row, and continued valid-sibling processing. Include a completed-state interleaving, safe handoff-failure behavior, and relevant strict worker/backend checks after T018. Use disposable PostgreSQL/Redis and blocked real AI traffic; keep verification changes separately reviewable and add no test framework. Depends on T018. The converge probe reproduced the current defect in memory using the actual transpiled recovery function with controlled database/queue collaborators; it did not run a new live-infrastructure acceptance pass.

## Phase 8: Code Review

- [X] T020 [P2] Bound recovery row-lock waiting and refuse publication when the transaction has insufficient remaining lifetime in `packages/database/src/services/summary-source.service.ts` per FR-005 and T018. The review reproduced a 28.5-second row-lock wait followed by a successful three-second Redis publication after the 30-second database deadline and a committed rejection. Preserve safe failures, candidate state, queue identity, and independent recovery; a Redis command timeout alone does not cover database lock waiting.
- [X] T021 Verify T020 separately using disposable PostgreSQL/Redis, the existing ignored synthetic fixtures, blocked outbound AI, and focused worker/backend checks. Reproduce long lock contention, verify bounded failure before publication and no late job, and rerun the terminal-transition, Redis-timeout cancellation, independent-sibling, and safe-diagnostic cases from T019. Record results in `specs/003-prepare-summary-input/verification.md`; no new framework or production data. Depends on T020.
