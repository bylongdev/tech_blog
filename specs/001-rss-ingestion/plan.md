# Implementation Plan: RSS Article Ingestion

- **Branch** — `codex/001-rss-ingestion`
- **Date** — 2026-12-04
- **Spec** — [RSS Article Ingestion](spec.md)
- **Body revision** — 2026-12-08. Implemented and verified T014–T021 on `codex/001-required-body`; see `verification.md`. Earlier baseline results alone do not verify this invariant.

## Summary

Reuse the existing worker, source-scoped identity, first-20 window, and scheduling. The body revision accepts only verified RSS encoded article content or Atom content, normalizes it once, and requires usable body plus title/link before a new RawArticle may be stored. Description, summary, snippet, and parser aliases cannot replace body. Drop invalid entries with safe reasons before persistence or AI handoff; continue other entries in both AI modes.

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
| `apps/workers/fetchers/fetcher.ts` and `clients/rss.client.ts` | Keep the parser and first-20 window. Preserve verified feed-format/native-field provenance before generic parser aliases lose that distinction. Accept RSS encoded body or Atom content, not description/summary/snippet. Use shared body normalization/usability and return safe per-entry rejection codes before persistence. |
| `apps/workers/jobs/fetch-sources.job.ts` and `services/logs/fetch-log.service.ts` | Keep RSS eligibility filtering. Isolate each source, including failures to start or update fetch logs. Record safe reasons and distinguish stored records, duplicates, and invalid entries. |
| `packages/database/src/services/raw-article.service.ts` and `apps/workers/services/crud/save-articles.service.ts` | Move the affected raw-insert transaction/mapping and source-identity checks into the database package's focused service using its shared Prisma client. Enforce required normalized body and verified source at that boundary; retain a worker-facing delegate and existing queue ownership. Preserve identity/deduplication and unrelated candidate writes. Count rejects separately from failed storage and hand off only newly accepted rows. |
| `apps/workers/index.ts` and existing queue modules | Keep the current scheduler. In AI-off mode, skip AI consumer initialization, enqueueing, and candidate requeueing. Preserve the existing handoff for newly ingested records in AI-enabled mode. |
| `packages/shared/DTO/rawArticleDTO.ts`, `DTO/article-body.dto.ts`, `utils/article-body.helper.ts`, and `index.ts` | Require `content` and `bodySource` on new ingestion DTOs. Define shared body-origin/rejection contracts and pure normalization/usability helpers used by ingestion and 003; keep package imports side-effect free. Normalize publisher markup/entities once and validate stored plain text without decoding/stripping it a second time. |
| `packages/database/prisma/schema.prisma` and a new forward migration | Add nullable `RawArticle.bodySource` with `ArticleBodySource` values `RSS_CONTENT_ENCODED`/`ATOM_CONTENT`. Require verified source and usable content on every new insert through the database service. Leave historical content/source nullable and unchanged; preserve old identity migrations. Generate and verify the client and upgrade behavior. |
| `.env.example` and `README.md` | Document the AI mode and the RSS-only verification workflow. |

## Complexity Tracking

The schema change is needed because the current global URL constraint rejects independent records from separate sources. The effective identity also preserves the distinction between a publisher GUID and a URL fallback. Use a single forward migration and keep existing article IDs and relations.

The paragraph above describes the original identity change. The body revision uses its own forward migration, not a rewrite of that migration. A provenance marker is necessary because historical nonempty `content` may have originated in RSS description. Do not infer a marker from text length or guess that old content is genuine body. Shared normalization removes untrusted markup, decodes supported entities once, and keeps encoded literal text meaningful; 003 validates this normalized plain text rather than cleaning it again. The bounded navigation policy is defined in the spec and shared across both stages.
