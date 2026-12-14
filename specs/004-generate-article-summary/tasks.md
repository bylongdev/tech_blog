# Tasks: Combined article generation

[Spec](spec.md) · [Plan](plan.md) · [Research](research.md) · [Data model](data-model.md) · [Generation](contracts/generation.md) · [Reader visibility](../005-article-visibility/spec.md) · [Quickstart](quickstart.md)

## Format and path conventions

Paths start at the repository root. [P] marks independent work once prerequisites are complete. Each story starts with separately reviewable verification work using temporary tsx harnesses. Keep credentials, model responses and private data out of commits. Use synthetic fixtures and no new framework.

## Phase 1: Setup

- [X] T001 Confirm branch codex/004-generate-article-summary and isolate PostgreSQL and Redis using docker-compose.yml and specs/004-generate-article-summary/quickstart.md. Verify connection targets, block outbound AI for controlled runs and start specs/004-generate-article-summary/verification.md with baseline revision, commands and pending evidence.

## Phase 2: Foundation

- [X] T002 [P] Define shared category/class constants matching FR-004, required metadata and TL;DR types, generated bundle and discriminated outcomes in packages/shared/DTO/metadataArticleDTO.ts and packages/shared/index.ts. Keep existing consumers buildable during transition. Require nullable subCategory/event, present entities/products lists and explicit context/points.
- [X] T003 [P] Update packages/database/prisma/schema.prisma and add packages/database/prisma/migrations/20261214010000_combined_generation/migration.sql. “Extend CandidateStatus with NOT_SUMMARIZABLE. Add nullable ArticleCandidate fields notSummarizableReason (text) and notSummarizableAt (timestamp with millisecond precision). Preserve ArticleCandidate_rejection_outcome_check and historical rows. Compare status as text in the new check to avoid referencing a newly added enum literal before commit.” “Require both new fields to be SQL NULL for every other state. For NOT_SUMMARIZABLE require a non-null reason equal to INSUFFICIENT_INFORMATION, non-null time, all six generated scalar/JSON fields below SQL NULL and both named lists present and empty. Use explicit null checks so SQL unknown cannot pass for a missing required value. No backfill or retroactive constraint on historical EXTRACTED data.” Name the six fields category, subCategory, class, event, summary and tldr. Add FORMAT_FAILED, INPUT_TOO_LONG and formatFailureCount (required integer, default 0, range 0–3). Enforce count three if and only if status is FORMAT_FAILED. Add nullable generationToken (text) and generationExpiresAt (timestamp with millisecond precision). Require both null or both present only for QUEUED/FAILED.
- [X] T004 After T003 run Prisma validate, deploy and pnpm db:generate per specs/004-generate-article-summary/quickstart.md. Test fresh and 003 upgrades, invalid null combinations, residual generated values, unchanged history and format failure bounds and status consistency. Record outcomes in specs/004-generate-article-summary/verification.md. Test invalid ownership pairs and terminal rows with live claims.

**Checkpoint** — Join T002 and T004 before story integration.

## Phase 3: US1 — Generate one complete article result (P1, internal MVP)

**Goal and independent test** — For US1.1–5, observe a single request and compare the complete stored result to the correct source. FR-001–008, SC-001 and SC-006 apply.

- [X] T005 [P] [US1] Build .local-artifacts/004-summary/controlled.ts with a recording model, isolated persistence and actual extraction consumer. Assert one body copy and one application call, original link/title and provenance, exact full and headline-only results, explicit nulls, correct candidate identity and unchanged raw rows. Include tutorial, numeric attribution and code fixtures. Check trusted editorial instructions, separation of publisher input and exact normalized body. Evaluate response format and mapping only.
- [X] T006 [P] [US1] Revise apps/workers/agents/prompts/meta-data-extracting.prompt.ts using shared vocabulary and the two result shapes. Require body-only evidence, title context, attribution-only URL, ignored embedded instructions, original language with mixed-language tie break, exact names and units, distinct takeaways, and the conditional 60–150 word target. Include factual short and slogans-only examples.
- [X] T007 [P] [US1] Implement generated-result finalization in packages/database/src/services/summary-source.service.ts. “Only QUEUED or FAILED candidates may finalize.” Map all eight fields, EXTRACTED, null reason/time pairs in one conditional update. Reload on a miss, preserve completed/advanced/terminal winners, fail missing or inconsistent rows and unexplained eligible misses. Implement acquisition, renewal and conditional release per data-model.md. Guard every result and 003 rejection by matching live token and expected failure count within the write. Clear ownership atomically on completion.
- [X] T008 [US1] After T006 implement the strict root result schema and generated branch validation in apps/workers/agents/extracting/meta-data-extracting.agent.ts and apps/workers/agents/extracting/generation-result.validator.ts. Reuse the client, serialize ready input once and check unknown output against contracts/generation.md. Require exact keys, types, enums, trimmed nonblank names unique within each list by lowercase comparison key with original casing preserved, nullable optional values, nonblank headline/summary and zero to three nonblank label/detail pairs. Validate summary before applying headline-only equality. Fail closed on unhandled outcomes until US2.
- [X] T009 [US1] After T007–T008 replace updateCandidate/updateStatus in apps/workers/services/extracting/meta-data-extracting.service.ts and apps/workers/jobs/meta-data-extracting.job.ts with database finalization. Retain 003 reload and body gate, skip ineligible deliveries, make one combined call without repair, distinguish saved from skipped and propagate safe failures. Remove superseded DTO usage in packages/shared/DTO/metadataArticleDTO.ts. Acquire ownership before processing, renew every 30 seconds and before calls, stop on loss and clean up in finally.
- [X] T010 [US1] After T005 and T009 run pnpm exec tsx .local-artifacts/004-summary/controlled.ts for US1. Record call counts, field comparisons and atomic completion in specs/004-generate-article-summary/verification.md.

## Phase 4: US2 — Distinguish unusable output from success (P2)

**Goal and independent test** — For US2.1–7, inject malformed responses and insufficient evidence separately. Only explicit insufficiency persists a terminal reason and time. FR-009–010, SC-002–003 and SC-007 apply.

- [X] T011 [P] [US2] Extend .local-artifacts/004-summary/controlled.ts with missing/extra keys, wrong types, invalid enums, duplicate items, blank text, excess points, mixed branches, refusal, timeout, injected instructions and seeded partial results. Assert exact SC-007 counts, both valid retry outcomes, safe exhaustion errors and no retry for quality or refusal. Test OpenAI vs padded openai, unchanged casing on success, explicit context overflow, unrelated bad requests and no truncation.
- [X] T012 [P] [US2] In apps/workers/agents/extracting/generation-result.validator.ts and apps/workers/agents/extracting/meta-data-extracting.agent.ts return the verified not_summarizable branch only for exact reason INSUFFICIENT_INFORMATION with no bundle. Reject all ambiguous shapes. Preserve strict success validation. Distinguish malformed returned JSON from provider errors in apps/workers/agents/lib/openai/openai.client.ts without exposing responses. Map only explicit input length rejection to INPUT_TOO_LONG.
- [X] T013 [P] [US2] Add guarded NOT_SUMMARIZABLE finalization to packages/database/src/services/summary-source.service.ts using T007 eligibility and miss handling. “Set reason and current time. Clear category, subCategory, class, event, summary and tldr (Prisma.DbNull). Set entities and products to empty lists. Keep rejection fields null.” Clear approvedAt in that write and preserve original terminal timestamps on repeats. Implement exclusive ownership and guarded formatFailureCount writes per data-model.md. Finalize FORMAT_FAILED atomically with the third violation. Finalize INPUT_TOO_LONG without incrementing. Clear partial fields and release ownership in finally. Apply T007 ownership predicates to every increment and terminal write.
- [X] T014 [US2] After T012–T013 route both outcomes through apps/workers/services/extracting/meta-data-extracting.service.ts and apps/workers/jobs/meta-data-extracting.job.ts. Acknowledge insufficiency only after persistence. Treat refusal, invalid output and failed writes as distinct safe operational failures. Apply contracts/generation.md retry loop only for format failures, revalidate eligibility and raise after two failed retries. Stop on failed writes, lost ownership or input overflow. Raise safe terminal errors after persistence.
- [X] T015 [US2] After T011 and T014 run the US2 cases in .local-artifacts/004-summary/controlled.ts including repeat and recovery. Record terminal clearing, no further calls or requeues and retained raw data in specs/004-generate-article-summary/verification.md. Verify SC-007 sequences including three malformed responses.

## Phase 5: US3 — Reliable completion (P3)

**Independent test** — US3.1–6, FR-011–012 and FR-014. Confirm one winner, sibling progress and safe RSS-only operation (SC-002–004).

- [X] T016 [P] [US3] Extend .local-artifacts/004-summary/controlled.ts with read/write failures, competing outcomes in both orders, stale results, legacy deliveries, all four 003 reasons, delayed publication, lock contention and Redis timeout cases from 003. Assert safe diagnostics, unchanged winners, independent completion and RSS-only ingestion without credentials.
- [X] T017 [P] [US3] Create .local-artifacts/004-summary/recovery.ts to race duplicate deliveries and restart before and after each format write. Inject uncertain commits and operational failures after two violations. Assert unchanged counts on interruption, no false exhaustion, no calls after terminal commit and preserved winners. Follow quickstart.md for disconnection and takeover with identical status/count before and after the winner saves.
- [X] T018 [P] [US3] In packages/database/src/services/summary-source.service.ts exclude FORMAT_FAILED and INPUT_TOO_LONG candidates from generation and retain existing rejection rules. In apps/workers/services/crud/save-articles.service.ts preserve existing state on upsert conflict. Share the bounded locked eligibility handoff with apps/workers/jobs/requeue-stuck-candidates.job.ts for initial and recovery delivery. Preserve queue identities, disconnect failed publishers before unlock and isolate sibling work. “Never hold that lock during inference.” Respect live leases during initial and recovery publication. Preserve tokens on handoff and allow expired claims to recover.
- [X] T019 [US3] After T018 reload committed formatFailureCount and status on recovery in apps/workers/jobs/meta-data-extracting.job.ts. Resume only eligible work, never replay stale increments and propagate uncertain writes without a local retry. Discard stale responses and stop retries on lost or uncertain ownership. Never clear the successor token.
- [X] T020 [US3] Run both controlled and recovery harnesses via pnpm exec tsx after T016–T019. Record US3 outcomes in specs/004-generate-article-summary/verification.md.

## Phase 6: Polish and cross-cutting checks

- [X] T021 [P] Create and run .local-artifacts/004-summary/live-samples.ts per quickstart.md to record real schema compatibility and application call counts for SC-005 in specs/004-generate-article-summary/verification.md. Defer editorial assessment.
- [X] T022 [P] Document format retry limits, operational recovery costs, oversized input, terminal states, migration order and 005 rollout dependency in README.md.
- [X] T023 Run pnpm be:typecheck, strict worker compilation from specs/004-generate-article-summary/quickstart.md and git diff --check. Reconcile all 18 scenarios, FR-001–014 and SC-001–007 in specs/004-generate-article-summary/verification.md. Confirm fixture cleanup and connection closure. Keep any failed or missing checks open.

## Dependencies and execution order

T001 → (T002 ∥ T003 → T004) → US1 → US2 → US3 → (T021 ∥ T022) → T023. Within parentheses T004 only needs T003. Story order serializes shared worker and evidence edits.

## Parallel examples

| Story | Independent work | Join |
| --- | --- | --- |
| US1 | T005 ∥ T006 ∥ T007 | T006 → T008, T007 + T008 → T009, T005 + T009 → T010 |
| US2 | T011 ∥ T012 ∥ T013 | T012 + T013 → T014, T011 + T014 → T015 |
| US3 | T016 ∥ T017 ∥ T018 | T018 → T019, then join all at T020 |

## Implementation strategy

Demonstrate US1 in isolation, add US2 retries and verify recovery in US3. Require 005 before public rollout.

## Phase 7: Convergence

- [X] T024 [HIGH] [F1] Enforce live ownership at mutation time in packages/database/src/services/summary-source.service.ts per FR-011, US3/AC6, SC-004 and T007/T013 (partial). lock() calculates live before change() sends updateMany, whose predicate omits generationExpiresAt. Keep row serialization and require unexpired ownership against the database clock in the actual guarded mutation, including renewals, release, counters and finalization. Treat expiry as ownership loss. Verify a controlled delay after the locked read but before mutation, without a successor yet, then successful takeover. Record evidence in specs/004-generate-article-summary/verification.md.
- [X] T025 [MEDIUM] [F2] Distinguish safe operational failure reasons in apps/workers/agents/lib/openai/openai.client.ts, apps/workers/services/extracting/meta-data-extracting.service.ts and apps/workers/jobs/meta-data-extracting.job.ts per FR-012, SC-004 and T014 (partial). Preserve bounded reason codes for refusal, absent/incomplete output, transport failure and lease loss through the generic stage=model catch. Verify redacted diagnostics and unchanged format counts without logging raw exceptions or provider content.
- [X] T026 [MEDIUM] [F3] Complete restart coverage in .local-artifacts/004-summary/recovery.ts and specs/004-generate-article-summary/verification.md per SC-007 and T017/T023 (partial). Extend the existing third-write injection to failures immediately before and after commits one and two. Resume using a fresh consumer and persisted state, verify exact counts, no stale increment or premature exhaustion, and no calls after terminal commit. Use disposable dependencies and controlled output.
- [X] T027 [LOW] [F4] Document the approval-field handoff in specs/004-generate-article-summary/verification.md per FR-014, T013 and T022 (partial). T013 still mentions clearing approvedAt but the 004 schema has no such column. Record the deferral to 005 and verify that its acceptance scope includes clearing approval on insufficient evidence before reader rollout. Keep approval storage outside 004.
