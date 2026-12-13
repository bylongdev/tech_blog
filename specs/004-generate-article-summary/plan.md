# Implementation Plan: Combined article generation

**Branch**: `codex/004-generate-article-summary` | **Date**: 2026-12-14 | **Spec**: [004](spec.md)

## Summary

Keep the existing combined AI request. Validate one explicit result, then save either the entire generated bundle and EXTRACTED status together or a durable NOT_SUMMARIZABLE outcome. Feature 003 continues to reject invalid bodies before generation. No new engine, queue or reader API is needed. Persist FORMAT_FAILED and throw after three recorded format failures. Explicit input length rejection ends as INPUT_TOO_LONG.

## Technical Context

| Area | Choice |
| --- | --- |
| Runtime | Node.js 22, strict TypeScript ESM, NodeNext, pnpm workspaces, Docker Compose |
| Dependencies | Existing OpenAIClient and gpt-4o-mini, BullMQ and Redis, shared Prisma client and PostgreSQL |
| Scope and cost | One candidate per delivery, one body per application request, existing concurrency and recovery schedule. Transport retries and later attempts can add cost. |
| Validation | Controlled fixtures and a synthetic provider compatibility check. Editorial review follows separately. |
| Acceptance | Check schema, format, request construction and operational behavior. Defer editorial evaluation to later review. |

## Constitution Check

| Principle | Before design | After design |
| --- | --- | --- |
| Confidentiality | Limit source disclosure | Send only 003 input, use synthetic samples and log identifiers and codes only. |
| Integrity | Keep source meaning and attribution | Strict validation precedes a single guarded write. Raw data stays unchanged. |
| Resilience | Isolate failures | Preserve locked recovery and exclude both terminal outcomes. |
| Quality before display | Generation grants no approval | Require 005 before public rollout. |
| One function | Produce one combined result | All changes support generation on this dedicated branch. |

The scope covers generation only. Keep verification isolated from readers.

## Project Structure

### Documentation (this feature)

[Research](research.md) · [Data model](data-model.md) · [Worker contract](contracts/generation.md) · [Validation guide](quickstart.md)

### Source Code (repository root)

1. **Contract and validation, FR-001–008 and FR-010.** In packages/shared/DTO and packages/shared/index.ts define required metadata, TL;DR, bundle and outcome types plus shared vocabulary. Update existing MetadataArticleDTO consumers together. In apps/workers/agents/extracting/meta-data-extracting.agent.ts validate unknown output before returning it. Keep editorial instructions and examples in agents/prompts/meta-data-extracting.prompt.ts.
2. **Persistence, FR-009–012.** Extend packages/database/prisma/schema.prisma and add a forward migration. Implement conditional finalization in packages/database/src/services/summary-source.service.ts alongside existing state guards. Retire the two success writes in apps/workers/services/extracting/meta-data-extracting.service.ts. Use the shared Prisma client for a renewable per-candidate lease. Require its live token in each write, including failure increments and cleanup.
3. **Delivery, FR-001–002 and FR-009–012.** In apps/workers/jobs/meta-data-extracting.job.ts retain source reload and 003 rejection, call the agent once, then delegate finalization. Guard initial publication in services/crud/save-articles.service.ts with the same bounded handoff as jobs/requeue-stuck-candidates.job.ts. Preserve legacy consumers and safe failure reporting.
4. **Bounded retries, FR-010 and SC-007.** Classify malformed returned content at the agent boundary. Coordinate format retries in the extraction job through durable candidate state per [worker contract](contracts/generation.md). Never retry editorial quality. Count confirmed violations only. Store formatFailureCount and final status atomically. Recover operational interruptions separately. Compare trimmed names case-insensitively without rewriting source casing.
5. **Verification and rollout.** Follow the quickstart, record evidence and update README.md. Drain old workers, migrate, regenerate clients and deploy matching workers together. Keep reader traffic isolated until [005](../005-article-visibility/spec.md) enforces approval.

## Complexity Tracking

No new dependencies or constitutional exceptions. The new terminal outcome requires one forward migration. No implementation or runtime results are claimed here.
