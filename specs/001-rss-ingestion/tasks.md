# Tasks: RSS Article Ingestion

**Input** — [Specification](spec.md), [implementation plan](plan.md), [research](research.md), [data model](data-model.md), [worker contract](contracts/worker-ingestion.md), and [verification guide](quickstart.md).

**Format** — Each task has an ID and file path. `[P]` identifies tasks that can run in parallel after their stated dependencies. `[US1]` identifies work for the single user story in this specification.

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

## Dependencies and Execution Order

- T001 → T002 and T003 in parallel → T004.
- T004 → T005, T006, and T007 in parallel → T008 → T009.
- After T009, T012 can run alongside verification. Run T010 and T011 sequentially if sharing a worker or fixture database. T013 follows T010, T011, and T012.
- US1 is the only story. The MVP is complete after the worker has stored and reprocessed controlled RSS entries with AI disabled and the independent verification has passed.

## Parallel Example — User Story 1

After the foundation is ready, one changeset can normalize feeds in `apps/workers/fetchers/fetcher.ts`, another can update storage in `apps/workers/services/crud/save-articles.service.ts`, and a third can update logging in `apps/workers/services/logs/fetch-log.service.ts`. Bring them together in T008.

## Implementation Strategy

Establish the source-scoped storage contract first, then connect RSS parsing, storage, and logging to the existing worker. Verify the RSS-only run on the same branch with the verification work reviewable separately. HTML extraction, summarization, and the reading interface remain outside this increment.

## Verification Results

- T004 — PostgreSQL 17 passed a fresh Prisma deployment, a legacy backfill preserving existing article IDs and a related candidate, and rollback on an unusable legacy URL. Prisma client generation passed and schema diff detected no changes.
- T010 — Two controlled RSS-only worker cycles passed source filtering, the feed cap, optional fields, empty and malformed feeds, source and log failure isolation, same-source GUID transitions in both directions, and the same URL across sources. A separate Redis smoke check confirmed AI-enabled persistence still queues a new candidate once. The smoke check used synthetic articles and made no OpenAI calls.
- T011 — The worker scheduled exactly 300,000 ms after completion. A virtual timer recorded consecutive cycle starts at 0 ms and 300,000 ms.
- T013 — The focused worker and backend TypeScript checks, Compose configuration validation, and `git diff --check` passed. The broad root TypeScript check still reports pre-existing frontend configuration errors and a classification service signature error outside this change.
