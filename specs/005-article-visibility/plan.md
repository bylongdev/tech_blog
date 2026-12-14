# Implementation Plan: Article Visibility

**Branch** (target) `codex/005-article-visibility` | **Date** 2026-12-14 | **Spec** [005](spec.md)

## Summary

Gate every reader article query on approval of the current candidate version. Preserve administrator inspection of every candidate and display read-only verification independently of processing status. Close the 004 handoff by invalidating approval on content replacement or removal. Review decisions, approval controls and verification filters remain separate.

## Technical Context

| Area | Design |
| --- | --- |
| Language and platform | Node.js 22 project runtime, strict TypeScript ESM with NodeNext on the server, pnpm workspaces, Docker Compose, browser UI |
| Dependencies | Existing Express 5 session and role middleware, Next.js 16, Prisma 7 shared client, PostgreSQL, BullMQ and Redis for existing worker flows |
| Project type | Web application and asynchronous processing monorepo |
| Storage | One nullable timestamp per candidate, additive forward migration without backfill |
| Performance and scale | One bounded query per public page of ten, no per-row approval queries. Preserve the existing full admin list. Verify 100 mixed candidates and examine query ordering with tied times. No new latency target. |
| Constraints | Fail closed, preserve source attribution and 003/004 processing, no live AI dependency, no new public detail or approval endpoint |
| Testing | Prisma validation, generation, migration upgrade, backend and worker type checks, frontend lint/build and isolated role, UI and concurrency scenarios in [quickstart](quickstart.md) |

## Constitution Check

| Gate | Before design | After design |
| --- | --- | --- |
| I Confidentiality | Pass. Readers need only approved articles. | Pass. Scoped reads, restricted admin operations, synthetic fixtures and no credential logging. |
| II Integrity | Pass. Approval follows the current content. | Pass. Atomic invalidation, unchanged source fields and idempotent duplicate handling. |
| III Availability and resilience | Pass. No new dependency on external sources. | Pass. Query failures remain visible and never relax access. Existing source isolation and recovery remain intact. |
| IV Summary quality before display | Pass. Explicit review is a prerequisite. | Pass. No automatic approval or historical grants. Without an independent quality decision all candidates stay hidden. |
| V One function at a time | Pass. Only visibility and its administrative indication. | Pass. Three independently testable stories with five measurable outcomes. |

## Project Structure

### Documentation (this feature)

- Phase 0 — [Research](research.md) records alternatives and resolved decisions.
- Phase 1 — [Data model](data-model.md), [reader contract](contracts/reader-visibility.md), [admin contract](contracts/admin-visibility.md) and [validation guide](quickstart.md).

### Source Code (repository root)

| Boundary | Planned changes |
| --- | --- |
| packages/database/prisma | Extend schema.prisma and add a forward migration. Regenerate the client without editing generated files. |
| packages/database/src/services | Keep article read projections and approval scoping in a focused candidate read service using shared prisma. Extend summary-source.service.ts guarded mutations for US3. |
| apps/backend/src | Delegate affected reads from services/article.service.ts, retain v1 and v2 separation in routes, validate offsets and prevent stale caching. Preserve unrelated monthly counts and deletes. |
| packages/shared | Declare @techblog/shared as workspace:* in both apps/backend/package.json and apps/frontend/package.json and update pnpm-lock.yaml. Share the admin verification field contract across management list and detail mappings. Keep it out of public projections. |
| apps/frontend | US1 uses app/page.tsx and components/article-card.tsx. US2 uses app/admin/dashboard/articles/article-table/{get-data,columns}.tsx and [id]/{get-article,article-details}.tsx. |
| apps/workers | Reuse existing extraction, recovery and duplicate handling. Verify the persistence transitions without a second worker workflow. |

**Structure decision** — The database owns eligibility and guarded writes. The backend owns role checks and response mapping. The frontend displays the resulting state.

## Delivery and verification

Use the dedicated target branch before implementation. Keep reader traffic isolated through migration and replacement of all old workers and public servers. Deploy compatible admin reads before their UI, discard cached pre-release results, then verify the empty public collection and all access checks before reopening. Never route traffic back to an unfiltered build. If rollback is necessary, keep readers isolated and approval disabled until compatible builds are restored.

Keep the four verification scripts in .local-artifacts/005-visibility/ outside Git and Docker build contexts. Track their preparation separately under 005 and record redacted results in specs/005-article-visibility/verification.md during implementation. No constitution exceptions are needed.
