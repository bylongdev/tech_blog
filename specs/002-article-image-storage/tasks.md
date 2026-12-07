# Tasks: Background Article Image Storage

**Input** — [Specification](spec.md), [implementation plan](plan.md), [research](research.md), [data model](data-model.md), [worker contract](contracts/image-worker.md), and [verification guide](quickstart.md).

**Format** — `[P]` identifies work that can run in parallel after its dependencies are complete. `[US1]` identifies the single user story. Paths are relative to the repository root.

## Phase 1 — Setup

- [X] T001 Create `codex/002-article-image-storage` from `dev` before changing product code, as directed by `specs/002-article-image-storage/plan.md`. Prepare the isolated PostgreSQL, Redis, and file storage described in `specs/002-article-image-storage/quickstart.md`.

## Phase 2 — Foundational

- [X] T002 [P] Add `ArticleImage` and its indexed relation to `RawArticle` in `packages/database/prisma/schema.prisma`. Apply the constraints “Stable generated ID for the image row,” “Required. Foreign key to `RawArticle` and the original stored image URL. The pair is unique,” and “`PENDING`, `PROCESSING`, `STORED`, `FAILED`, or `REJECTED`.” For the stored-file metadata apply “Set together only after successful validation and file publication.” For processing state apply “Durable count of started attempts and the time pending work becomes eligible,” “Present for processing rows. A worker can finalize only with the current claim,” and “Safe diagnostic code and state timestamps.” Add indexes for due work and `RawArticle.createdAt` discovery as specified in `specs/002-article-image-storage/data-model.md`.
- [X] T003 [P] Add the `sharp` dependency and private worker and request scripts in `apps/workers/package.json`, update `pnpm-lock.yaml`, and expose `wk:images` and `wk:images:request` through root `package.json` as documented in `specs/002-article-image-storage/contracts/image-worker.md`.
- [X] T004 [P] Validate `ARTICLE_IMAGES_AUTO_FROM` and `ARTICLE_IMAGES_STORAGE_DIR` in `apps/workers/config/image-worker.config.ts` and document the settings in `.env.example`. Capture the stable UTC activation cutoff between RSS cycles after pre-enable writes finish. Centralize the two-retry budget, fixed 30-second delay, and concurrency limits from `specs/002-article-image-storage/contracts/image-worker.md`.
- [X] T005 Add a forward `migration.sql` under `packages/database/prisma/migrations/` for `packages/database/prisma/schema.prisma`. Run `pnpm db:generate` and verify the new migration on fresh and existing disposable databases. Confirm existing article rows and saved URLs remain intact.

## Phase 3 — User Story 1 — Keep Copies of Images from Stored Articles (P1)

**Goal** — Store retrievable copies of eligible images from already-saved articles without interrupting RSS ingestion.

**Independent test** — Use controlled fixtures on an isolated stack. Hold one image response open and confirm RSS can save an article. Verify that new articles are processed automatically, explicitly requested old articles are processed, and other old articles generate zero requests. Check the stored file, the article and URL association, and the per-image outcome.

### Implementation

- [X] T006 [P] [US1] Implement downloads in `apps/workers/clients/image-http.client.ts`. Accept public HTTP(S) destinations without URL credentials, validate each resolved destination and redirect before connecting, and enforce three redirects, a 30-second total network deadline, and a streamed limit of 10 MiB. Return safe temporary or permanent outcomes without including response content or credentials in diagnostics.
- [X] T007 [P] [US1] Implement raster validation and file storage in `apps/workers/services/images/image-validation.service.ts` and `apps/workers/services/images/image-storage.service.ts`. Fully decode JPEG, PNG, and static WebP within the 16-million-pixel limit. Retain validated original bytes in an exclusive same-volume staging file and publish by a no-overwrite link under `articles/<rawArticleId>/<articleImageId>`. Keep keys relative and detected media types in metadata. Support revalidation of a published file and removal of incomplete staging files.
- [X] T008 [P] [US1] Implement durable image registration and state transitions in `apps/workers/services/images/article-image.service.ts`. Reuse the unique `(rawArticleId, originalUrl)` pair across automatic and explicit requests. Persist the attempt count and next eligible time. Claim only due work whose delivered generation equals `attemptCount + 1`, and ignore early or stale jobs without consuming the budget. Use a two-minute lease and fence finalization by claim token. Apply the two-retry budget and terminal states in `specs/002-article-image-storage/data-model.md` and use safe diagnostic codes.
- [X] T009 [P] [US1] Add the `article-images` delivery adapter in `apps/workers/queues/article-images.queue.ts`. Reuse Redis configuration with a bounded producer failure policy. Deliver only the image row ID and attempt generation, use a stable job ID for each generation, and let PostgreSQL own the retry schedule in `specs/002-article-image-storage/research.md`.
- [X] T010 [P] [US1] Discover committed `RawArticle` rows at or after the fixed cutoff and register missing article and URL pairs in bounded batches in `apps/workers/jobs/discover-article-images.job.ts`. Dispatch only due work and reconcile persisted requests whose delivery was missed. Avoid moving a cursor past articles that may become visible after a previous poll.
- [X] T011 [P] [US1] Implement the database-only owner command in `apps/workers/jobs/request-article-images.job.ts`. Validate every supplied article ID before registering work, use saved URLs from the selected records only, and report unknown IDs, articles without URLs, and newly registered versus existing work.
- [X] T012 [US1] Integrate the delivery consumer and independent process in `apps/workers/queues/workers/article-images.worker.ts` and `apps/workers/image-worker.ts`. Use two concurrent downloads. Verify the current claim before publishing and marking an image `STORED`. Recover expired claims, adopt a validated file published before a database update, and apply bounded retries without changing the RSS or AI entry points.
- [X] T013 [US1] Wire the opt-in `image-worker` service and private `article_images` volume in `docker-compose.yml`. Reuse `apps/workers/Dockerfile`, require migrations before startup, and verify that the service can stop or restart independently of RSS ingestion.

### Verification

- [X] T014 [US1] Run the controlled acceptance checks in `specs/002-article-image-storage/quickstart.md` against `apps/workers/image-worker.ts`. Confirm zero image requests before the article commits. Record coverage of new and owner-selected old articles, absent URLs, multiple images, RSS availability during a held response, duplicate delivery, the fixed delay and two-retry limit, ignored early or stale jobs, and rejected input.
- [X] T015 [US1] Verify the interruption and persistence scenarios in `specs/002-article-image-storage/quickstart.md` against `apps/workers/services/images/image-storage.service.ts` and `docker-compose.yml`. Exercise interrupted transfer, publication before database update, and container replacement with the volume preserved. Record outcomes separately from the implementation changes.

## Phase 4 — Polish and Cross-Cutting Concerns

- [X] T016 Document image worker activation, selected-article requests, and local verification in `README.md` and check `specs/002-article-image-storage/contracts/image-worker.md` against the implemented commands. Review evidence for SC-001 through SC-006 in `specs/002-article-image-storage/spec.md`; run applicable repository checks listed in `AGENTS.md` and the Gitleaks hook at `.githooks/pre-commit` if committing.

## Dependencies and Execution Order

- T001 → T002, T003, and T004 in parallel → T005.
- T005 → T006, T007, T008, and T009 in parallel. T010 depends on T008 and T009. T011 depends on T008 and can run alongside T010.
- T012 follows T006 through T011. T013 follows T012. T014 and T015 follow T013 and should run sequentially if sharing fixtures or services. T016 follows T014 and T015.
- US1 is the only story. It is complete when the image worker passes its acceptance checks independently and RSS still ingests articles while image processing is unavailable.

## Parallel Example — User Story 1

After the database foundation is ready, work independently on the HTTP client (`apps/workers/clients/image-http.client.ts`), raster validation and storage (`apps/workers/services/images/`), durable state transitions (`apps/workers/services/images/article-image.service.ts`), and the queue adapter (`apps/workers/queues/article-images.queue.ts`). Integrate them when the separate image process is wired in T012.

## Implementation Strategy

Deliver US1 as the MVP. Establish the database and configuration first, then wire validated file storage, durable processing, and the selected-article command into the independent worker. Verify normal processing and restart behavior before calling it complete. Thumbnail selection, public serving, and article or image retention remain separate work.

## Verification Results

- T005 — Prisma client generation passed. The full migration chain deployed on fresh PostgreSQL. An upgrade from the previous migrations preserved an existing article and its saved image URL, and the deployed schema matched Prisma.
- T014 — The controlled HTTP, PostgreSQL, and Redis run verified commit-gated discovery, selected old articles, duplicate URLs, multiple stored originals, and normal RSS storage while a response was held. It verified checked-address pinning on redirects, rejection of unsafe or invalid input, the 10 MiB and pixel limits, two fixed-delay retries, and ignored stale deliveries. The owner command also registered requests while Redis was unavailable.
- T015 — Simulated interruption recovered a valid published file, rejected an invalid canonical file, and removed partial staging bytes. The Docker worker built successfully and its Compose service started and was replaced. The saved fixture stayed byte-identical on the same named volume.
- T016 — Focused TypeScript checks covered both worker entry points and the request command. Compose configuration and whitespace checks passed.
