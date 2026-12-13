# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Coding standards, naming conventions, error-handling, security, and documentation rules are in `AGENTS.md` (mirrored in `.github/copilot-instructions.md`). Follow them; they are not repeated here.

## Clarifying Questions

When a requirement, design choice, or detail is unclear, use the `AskUserQuestion` tool to ask the user instead of guessing or asking in plain text.

## Commands

Run from the repo root (pnpm workspaces):

- `pnpm install` — install dependencies
- `pnpm be:dev` / `pnpm be:typecheck` — run / type-check the Express backend (`apps/backend`)
- `pnpm fe:dev` — Next.js frontend; lint/build with `pnpm --filter @techblog/frontend lint` / `build`
- `pnpm wk:dev` — full worker loop (queue listeners + periodic fetch cycle)
- `pnpm wk:queue:listen` — BullMQ queue listeners only
- `pnpm wk:source:register` — upsert sources from the source registry into the DB
- `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:studio` / `pnpm db:reset` — Prisma
- `docker compose up -d postgres redis` — infrastructure only, for host-based development
- `docker compose up --build` — full stack (migrates, registers sources, starts all apps; frontend on :3000, backend on :4000)

There is no test suite (root `pnpm test` is a placeholder). Only the backend has a `typecheck` script; workers have no tsconfig/typecheck script of their own.

## Environment

All apps load the root `.env` via `dotenv` with `path.resolve(process.cwd(), "../../.env")`, so scripts must be run with cwd = the package directory (which `pnpm --filter` does). See `.env.example`. `DATABASE_URL` in `.env.example` points at the compose `postgres` host; use `localhost` for host-based development. Backend env is validated with zod in `apps/backend/src/config/env.ts` (`SESSION_SECRET` ≥ 32 chars). Workers read `REDIS_HOST/PORT/PASSWORD`, `OPENAI_API_KEY`, `OPENAI_DEFAULT_MODEL`. The frontend reaches the backend through `SERVER_API_URL`.

## Architecture

### Packages
- `packages/database` — Prisma schema/migrations and the shared `prisma` client (`src/client.ts`, uses `@prisma/adapter-pg`). Generated client lives in `packages/database/generated` (do not edit). Consumers import it as `@techblog/database/src/client.js`.
- `packages/shared` — DTO types only, exported from `index.ts` as raw TS (no build step).

### Worker pipeline (`apps/workers`)
`index.ts` starts the queue listeners, then every 5 minutes runs: `registerSources` → `fetchSources` → `requeueStuckCandidates`.

1. **Sources**: each `sources/*.source.ts` exports a `SourceConfig`; they are listed in `sources/registers/source.registry.ts` and upserted by slug. (`.github/skills/source-register/SKILL.md` describes adding one.)
2. **Fetch**: `fetchSources` loads enabled `RSS` sources, fetches via `fetchers/fetcher.ts` + `clients/rss.client.ts`, records a `FetchLog` (RUNNING → SUCCESS/FAILED), and saves via `RawArticleService.bulkSave` (`services/crud/save-articles.service.ts`).
3. **bulkSave** creates `RawArticle` + `ArticleCandidate` rows and enqueues `meta_extracting` on the `extracting` queue with deterministic jobId `extract-<candidateId>`.
4. **extracting queue** (`queues/workers/extracting.worker.ts`, concurrency 2): OpenAI metadata extraction → candidate status `EXTRACTED`.
5. **embedding queue** (`queues/workers/embedding.worker.ts`) handles job names `register_candidate` → `create_embedding` → `find_best_match`. Embedding sets `EMBEDDED`; grouping (`services/grouping/article-grouping.service.ts`, cosine similarity) assigns `ArticleGroup` and sets `GROUPED`. Note: nothing currently enqueues `register_candidate`, so the embedding stage is not automatically chained after extraction. This is likely a missing step rather than intentional; confirm with the user before wiring it up.
6. **Recovery**: `requeueStuckCandidates` re-adds missing `extracting` jobs for `QUEUED`/`FAILED` candidates older than a 2-minute grace period, relying on the deterministic jobId to avoid duplicates.

Layering: `queues/workers/*.worker.ts` dispatch by job name → `jobs/*.job.ts` orchestrate → `services/*` own DB logic → `agents/*` wrap AI calls (`agents/lib/openai`, `agents/lib/ollama`, prompts in `agents/lib/prompts`). `QueueProducer` (`queues/producer.queue.ts`) wraps BullMQ queues with `removeOnComplete/removeOnFail`; always `close()` it in `finally`.

`CandidateStatus`: `QUEUED → EXTRACTED → EMBEDDED → GROUPED → PROCESSED`, or `FAILED`.

### Backend (`apps/backend`)
Express 5 with `express-session` persisted via `PrismaSessionStore` (`AuthSession` model). Routes: `/auth`, `/admin`, `/api/v1/*` (requires auth + `ADMIN` role), `/api/v2/*` (public). Route handlers delegate to `src/services/*`; errors flow through `asyncHandler` + `HttpError` + `error-handler.middleware.ts`. The first registered user becomes `ADMIN`.

### Frontend (`apps/frontend`)
Next.js 16 / React 19 App Router with shadcn/ui and Tailwind 4. Next route handlers under `app/api/auth/*` proxy to the backend (`SERVER_API_URL`) and forward session cookies; admin UI is under `app/admin`.
