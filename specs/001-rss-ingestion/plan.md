# Implementation Plan: RSS Article Ingestion

- **Branch** — Planning on `main`. Create `codex/001-rss-ingestion` before implementation.
- **Date** — 2026-12-04
- **Spec** — [RSS Article Ingestion](spec.md)

## Summary

Reuse the existing RSS worker to turn configured RSS sources into standardized article records. The worker already selects enabled RSS sources, preserves feed order for its 20-entry limit, and waits five minutes between cycles. The implementation will address entry validation, source-scoped identity, logging, and the AI startup dependency so the worker can store articles with AI disabled.

## Technical Context

| Area | Context |
| --- | --- |
| Runtime | Node.js 22 in the worker container, TypeScript ESM, and pnpm workspaces |
| Existing dependencies | `rss-parser` for feeds, Prisma for storage, and BullMQ with Redis for downstream jobs in AI-enabled mode |
| Storage | PostgreSQL `Source`, `RawArticle`, and `FetchLog` tables |
| Verification | Existing `pnpm wk:dev` and Prisma Studio with controlled feeds and an isolated database. Keep targeted regressions independently reviewable. The root `pnpm test` script is a placeholder. |
| Scope and timing | Consider the first 20 entries per enabled RSS feed. Run at startup and wait five minutes after each worker cycle ends. |

## Constitution Check

The design passed the pre-design and post-design checks. Credentials stay in environment variables and diagnostics omit raw feed content and sensitive URLs. Normalization preserves attribution and article identity. Source failures are isolated, including failures in fetch-log writes. This plan covers one function, with a dedicated implementation branch and acceptance scenarios in the [verification guide](quickstart.md). The AI summary display rules apply to later work.

## Project Structure

### Documentation

- [Research and decisions](research.md)
- [Data model and migration](data-model.md)
- [Worker ingestion contract](contracts/worker-ingestion.md)
- [Verification guide](quickstart.md)

### Source Code

| Area | Planned change |
| --- | --- |
| `apps/workers/fetchers/fetcher.ts` and `clients/rss.client.ts` | Keep the existing parser and 20-entry window. Normalize individual entries and return usable records and rejection reasons separately. Handle missing encoded content and invalid optional metadata without losing valid entries. |
| `apps/workers/jobs/fetch-sources.job.ts` and `services/logs/fetch-log.service.ts` | Keep RSS eligibility filtering. Isolate each source, including failures to start or update fetch logs. Record safe reasons and distinguish stored records, duplicates, and invalid entries. |
| `apps/workers/services/crud/save-articles.service.ts` | Insert standardized records using the source-scoped identity. Treat a conflict on that identity as a skip and preserve the original record. Count successful raw storage independently of AI handoff. |
| `apps/workers/index.ts` and existing queue modules | Keep the current scheduler. In AI-off mode, skip AI consumer initialization, enqueueing, and candidate requeueing. Preserve the existing handoff for newly ingested records in AI-enabled mode. |
| `packages/shared/DTO/rawArticleDTO.ts` | Carry the publisher GUID as optional data and keep the effective identity distinct. |
| `packages/database/prisma/schema.prisma` and migrations | Add and backfill the effective identity, enforce uniqueness within a source, and remove the existing global URL uniqueness rule. |
| `.env.example` and `README.md` | Document the AI mode and the RSS-only verification workflow. |

## Complexity Tracking

The schema change is needed because the current global URL constraint rejects independent records from separate sources. The effective identity also preserves the distinction between a publisher GUID and a URL fallback. Use a single forward migration and keep existing article IDs and relations.
