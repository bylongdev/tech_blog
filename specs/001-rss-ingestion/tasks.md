# Tasks: RSS Article Ingestion

**Input** — [Specification](spec.md), [implementation plan](plan.md), [research](research.md), [data model](data-model.md), [worker contract](contracts/worker-ingestion.md), and [verification guide](quickstart.md).

**Format** — Each task has an ID and file path. `[P]` identifies tasks that can run in parallel after their stated dependencies. `[US1]` identifies work for the single user story in this specification.

**Revision status (2026-12-08)** — T001–T013 and their results below describe the completed original baseline. They do not verify the new required-body/provenance contract. T014–T021 cover the verified body revision; feature 003 depends on their completion. Do not mark the revised feature complete using historical checkmarks or evidence.

## Phase 1 — Setup

- [X] T001 Create and switch to `codex/001-rss-ingestion` before changing application code, as recorded in `specs/001-rss-ingestion/plan.md`. Prepare the isolated verification environment described in `specs/001-rss-ingestion/quickstart.md`.

## Phase 2 — Foundational

- [X] T002 [P] Update `packages/database/prisma/schema.prisma` to require `ingestionIdentity`, enforce uniqueness on `(sourceId, ingestionIdentity)`, and remove the global `link` and old source-and-GUID uniqueness rules. Preserve the existing `Source` and `ArticleCandidate` relationships.
- [X] T003 [P] Update `packages/shared/DTO/rawArticleDTO.ts` to carry the effective identity separately from the optional publisher GUID. Preserve the rules “Store a usable title and original HTTP(S) article URL,” “Preserve usable HTTP(S) image URLs. Use an empty list when none are available,” and “Use null for unavailable values, including an invalid optional date” at the appropriate normalization or persistence boundary specified in `specs/001-rss-ingestion/data-model.md`.
- [X] T004 Create one forward `migration.sql` under `packages/database/prisma/migrations/` for `packages/database/prisma/schema.prisma`. Backfill from nonblank publisher GUIDs or stored original URLs and preserve row IDs, source relationships, and related candidates. Stop and report invalid fallback URLs or identity conflicts without deleting or merging articles. Verify the migration on a clean database and an isolated legacy copy and run `pnpm db:generate`.

## Phase 3 — User Story 1 — Ingest Articles from Configured RSS Feeds (P1)

**Goal** — Store standardized articles from eligible RSS sources through the existing worker, including when AI is disabled.

**Independent test** — Run the worker against controlled feeds with AI disabled and no API key. Inspect stored records, source outcomes, and cycle timing. Repeat the feed inputs to verify that stored articles stay unchanged.

### Implementation

- [X] T005 [P] [US1] Normalize the first 20 feed entries in feed order in `apps/workers/fetchers/fetcher.ts` and update the result contract in `apps/workers/fetchers/IFetcher.ts`. Reuse `apps/workers/clients/rss.client.ts`. Require a usable title and original HTTP(S) URL. Keep cleaned text, source attribution, and usable metadata. Report unusable entries separately and handle absent encoded content without failing valid entries.
- [X] T006 [P] [US1] Update `apps/workers/services/crud/save-articles.service.ts` to persist `guid:<GUID>` or `url:<original URL>` as the effective identity within the source and keep the publisher GUID nullable. Map unavailable optional values to null, keep `rawHtml` nullable and historical values intact, and “Record when the article was fetched. Keep it unchanged on a repeat.” Distinguish stored records, conflicts on the exact identity key, and other storage failures. Keep raw-storage results independent of the optional AI handoff.
- [X] T007 [P] [US1] Update `apps/workers/services/logs/fetch-log.service.ts` to capture safe failure reasons and distinct considered and stored counts. Reuse existing statuses and keep raw feed content and sensitive URLs out of diagnostics.
- [X] T008 [US1] Integrate entry normalization, persistence outcomes, and fetch logging in `apps/workers/jobs/fetch-sources.job.ts`. Fetch only enabled RSS sources with usable feed URLs. Report unusable entries, storage failures, and source failures separately from duplicates. Keep processing other sources if one request or fetch-log write fails, using operator logs as a fallback.
- [X] T009 [US1] Update `apps/workers/index.ts` to read `WORKER_AI_ENABLED` and keep startup ingestion followed by a five-minute delay after each worker cycle ends. In AI-off mode, avoid loading `apps/workers/queues/queue-listener.ts`, skip candidate requeueing, and disable the AI handoff in `apps/workers/services/crud/save-articles.service.ts` through the option wired in `apps/workers/jobs/fetch-sources.job.ts`. Keep AI-enabled behavior as the default.

### Verification

- [X] T010 [US1] Run the controlled-feed acceptance cases in `specs/001-rss-ingestion/quickstart.md` using `apps/workers/index.ts`. Record evidence for filtering, entry-level normalization, the 20-entry cap, source and log failure isolation, repeats with GUID or URL fallback, the same URL across separate sources, and raw persistence with AI disabled. Keep any needed targeted regression work independently reviewable.
- [X] T011 [US1] Run the scheduling test from `specs/001-rss-ingestion/spec.md` §SC-006 against `apps/workers/index.ts`. Record startup and consecutive-cycle timestamps demonstrating the five-minute delay after completion.

## Phase 4 — Polish and Cross-Cutting Concerns

- [X] T012 [P] Document the AI mode and worker setup in `.env.example` and `README.md`, aligned with `specs/001-rss-ingestion/contracts/worker-ingestion.md`.
- [X] T013 Review verification results against `specs/001-rss-ingestion/spec.md` and `specs/001-rss-ingestion/quickstart.md`, check applicable repository validation commands in `AGENTS.md`, and ensure staged changes pass the Gitleaks hook in `.githooks/pre-commit` if committing.

## Historical Dependencies and Execution Order

- T001 → T002 and T003 in parallel → T004.
- T004 → T005, T006, and T007 in parallel → T008 → T009.
- After T009, T012 can run alongside verification. Run T010 and T011 sequentially if sharing a worker or fixture database. T013 follows T010, T011, and T012.
- US1 is the only story. The original MVP completed its historical checks; the revised body requirement still needs T014–T021.

## Parallel Example — User Story 1

After the foundation is ready, one changeset can normalize feeds in `apps/workers/fetchers/fetcher.ts`, another can update storage in `apps/workers/services/crud/save-articles.service.ts`, and a third can update logging in `apps/workers/services/logs/fetch-log.service.ts`. Bring them together in T008.

## Implementation Strategy

Establish the source-scoped storage contract first, then connect RSS parsing, storage, and logging to the existing worker. Verify the RSS-only run on the same branch with the verification work reviewable separately. HTML extraction, summarization, and the reading interface remain outside this increment.

## Verification Results

These are original-baseline results only. They are not evidence of body-required acceptance or parser-source provenance.

- T004 — PostgreSQL 17 passed a fresh Prisma deployment, a legacy backfill preserving existing article IDs and a related candidate, and rollback on an unusable legacy URL. Prisma client generation passed and schema diff detected no changes.
- T010 — Two controlled RSS-only worker cycles passed source filtering, the feed cap, optional fields, empty and malformed feeds, source and log failure isolation, same-source GUID transitions in both directions, and the same URL across sources. A separate Redis smoke check confirmed AI-enabled persistence still queues a new candidate once. The smoke check used synthetic articles and made no OpenAI calls.
- T011 — The worker scheduled exactly 300,000 ms after completion. A virtual timer recorded consecutive cycle starts at 0 ms and 300,000 ms.
- T013 — The focused worker and backend TypeScript checks, Compose configuration validation, and `git diff --check` passed. The broad root TypeScript check still reports pre-existing frontend configuration errors and a classification service signature error outside this change.

## Phase 5 — Required Body Revision (Verified)

**Goal** — Accept only verified publisher bodies, drop invalid incoming entries before storage/AI, and report rejection without stopping independent work. Implement on a new branch `codex/001-required-body`, before feature 003.

- [X] T014 Create the dedicated revision branch from the current reviewed baseline and record its name in `specs/001-rss-ingestion/plan.md`. Preserve unrelated working-tree changes and old verification history. Prepare the isolated dependencies and fixtures from `specs/001-rss-ingestion/quickstart.md`.
- [X] T015 [P] [US1] Define `ArticleBodySource` (`RSS_CONTENT_ENCODED`, `ATOM_CONTENT`) and body rejection codes (`MISSING_BODY`, `UNVERIFIED_BODY`, `EMPTY_BODY`, `NAVIGATION_ONLY_BODY`) in `packages/shared/DTO/article-body.dto.ts`. Add pure raw-body normalization and separate normalized-body usability validation in `packages/shared/utils/article-body.helper.ts`; export them from `packages/shared/index.ts`. Remove comments/script/style contents and tags with word boundaries, then decode basic named/nonbreaking-space and decimal/hexadecimal numeric entities in one pass and normalize whitespace, preserving meaning and encoded literal code. Stored plain text is not decoded/stripped again. Implement the spec's exact four-phrase navigation inventory and separator rules, with no length threshold. In `packages/shared/DTO/rawArticleDTO.ts`, require string content and a verified bodySource for new ingestion, retaining optional publisher metadata separately. Shared modules must import without AI/database/Redis/environment initialization.
- [X] T016 [P] [US1] Add nullable `RawArticle.bodySource` and `ArticleBodySource` to `packages/database/prisma/schema.prisma` in a new forward migration under `packages/database/prisma/migrations/`. Do not rewrite old migrations or infer a backfill from historical content. Preserve IDs, nullable old content, URLs, source relations, and candidates; new writes are guarded by T018. Run `pnpm db:generate` and verify fresh/upgrade migrations in disposable PostgreSQL, including null provenance remaining null.
- [X] T017 [US1] Update `apps/workers/clients/rss.client.ts`, `apps/workers/fetchers/fetcher.ts`, and `apps/workers/fetchers/IFetcher.ts` to preserve actual feed format and native publisher-body fields before ambiguous generic parser aliases obscure origin. Accept RSS encoded article content or native Atom content only; never promote RSS description, Atom summary, generated snippet, or title. Apply shared normalization/validation and return safe per-entry codes/positions for missing, unverified, empty, or navigation-only body. Do not fetch original web pages. Keep the first-20 window before validation. Depends on T015.
- [X] T018 [US1] Move the affected raw-article insert transaction, explicit data mapping, and identity checks into `packages/database/src/services/raw-article.service.ts` using the shared Prisma client. Enforce usable normalized content and verified bodySource for all new calls before insert; preserve existing source locks and identity/deduplication behavior. Add the necessary `@techblog/shared` workspace dependency in `packages/database/package.json`/`pnpm-lock.yaml` for the pure shared validation, without a dependency on worker code. Make `apps/workers/services/crud/save-articles.service.ts` delegate raw storage, count rejected inputs separately from storage errors/duplicates, and create candidates/AI deliveries only for accepted committed rows. Keep queue ownership in the worker. Depends on T015–T017.
- [X] T019 [US1] Update `apps/workers/jobs/fetch-sources.job.ts` and the affected `apps/workers/services/logs/fetch-log.service.ts` behavior to report safe rejection codes with source/position and distinct considered/stored/rejected/duplicate/failed outcomes. Rejecting an entry produces no raw/candidate/job and does not stop siblings/sources. A nonempty batch containing rejects is PARTIAL even when stored count is zero; empty feed is SUCCESS. Log persistence errors remain visible through safe operator logs. Apply the same body gate with AI enabled or disabled. Depends on T017–T018.
- [X] T020 [US1] Run the revised `specs/001-rss-ingestion/quickstart.md` checks with synthetic parser/feed fixtures and disposable persistence; record results in `specs/001-rss-ingestion/verification.md`. Verify genuine encoded RSS/native Atom positives, description/summary/snippet negatives, all body rejection reasons, all navigation phrases, direct invalid insert prevention, zero raw/candidate/AI work for rejects, partial/all-rejected/empty outcomes, log-write failures, AI modes, sibling/source continuity, first-20 window, identity/idempotency, and migration preservation. Keep verification work separate from implementation; no new test framework. Depends on T019.
- [X] T021 Document mandatory body/provenance and rejection logging in `README.md`. Run backend/shared compatibility checks with `pnpm be:typecheck`, focused worker/database TypeScript checks, Prisma generation/schema checks, and `git diff --check`; record exact results and outstanding blockers in `specs/001-rss-ingestion/verification.md`. Do not call the body gate implemented or allow dependent 003 rollout while required checks remain unverified. Depends on T020.

### Active revision dependencies

T014 → T015 and T016 in parallel; T017 follows T015; T018 follows T015–T017; T019 → T020 → T021. This is a revision of the ingestion function, not implementation work to hide inside feature 003. Existing historical results stay intact.
