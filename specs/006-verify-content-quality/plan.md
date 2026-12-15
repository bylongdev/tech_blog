# Implementation Plan: Validate Summary and TL;DR Schema

**Target branch** `codex/006-validate-summary-schema` | **Date** 2026-12-16 | **Spec** [006](spec.md)

## Summary

Validate the saved 004 pair deterministically. Keep a versioned result, recover interrupted checks and restrict dependent worker reads to current VALID pairs. Pause the earlier AI assessment workflow. Preserve generation and 005 publication behavior. Track registration and validation attempts independently across restarts. Apply the returning-pair policy in [data model](data-model.md).

## Technical Context

| Area | Choice |
| --- | --- |
| Runtime | Node.js 22, strict TypeScript ESM, NodeNext, pnpm workspaces |
| Platform | Background worker and operator commands. Docker Compose for isolated validation |
| Storage | PostgreSQL via shared Prisma client. Forward migration only. Redis and BullMQ remain for existing queues |
| Performance | One local check per claimed pair, zero model calls. Immediate registration plus non-overlapping startup and 60-second sweeps of up to 100 registrations and 100 due checks per pass |
| Scale | Indexed bounded batches, no historical backfill. Explicit historical requests take one candidate ID |
| Testing | Existing tsx and assertions, synthetic fixtures, isolated PostgreSQL and Redis, one automated CLI smoke check with managed worker lifecycle, no live ingestion |
| Scope | Worker, shared contracts and database support. No UI, API, metadata review, quality scoring or approval changes |

## Constitution Check

| Principle | Before design | After design |
| --- | --- | --- |
| Confidentiality | Pass. Limit inputs to saved pair and identity | Pass. Bounded diagnostics and private digests |
| Integrity | Pass. Check untrusted fields without altering them | Pass. Exact shapes, guarded writes, no reproduction of unsafe values |
| Resilience | Pass. Isolate failed candidates | Pass. Durable retries, independent sweeps and explicit errors |
| Quality before display | Pass. Structural checks grant no approval | Pass. Existing editorial obligations and 005 controls remain in force |
| One function | Pass. Verify saved pair structure | Pass. Queue suspension prevents legacy interference |

## Project Structure

### Documentation (this feature)

Phase 0 [research](research.md). Phase 1 [data model](data-model.md), [worker contract](contracts/worker.md) and [validation guide](quickstart.md). Archived quality artifacts are historical only.

### Source Code (repository root)

| Boundary | Planned integration |
| --- | --- |
| packages/shared | DTO/summary-schema.dto.ts and index.ts expose decisions, reason codes and safe field paths |
| packages/database | prisma/schema.prisma and new migration. src/services/summary-source.service.ts marks generated pairs. src/services/summary-schema.service.ts owns registration, identity, claims, guarded reads and result history |
| apps/workers | utils/helpers/summary-schema.helper.ts owns pure checks. agents/extracting/generation-result.validator.ts keeps 004 behavior through delegation |
| Worker lifecycle | jobs/meta-data-extracting.job.ts performs post-commit handoff. jobs/check-summary-schema.job.ts orchestrates checks. index.ts and queues/queue-listener.ts share one startup and shutdown path per process, keeping provider imports behind the AI guard |
| Operations | Add jobs/request-summary-schema.job.ts, checks/summary-schema-check.ts and scripts in both package manifests. Update README.md. Disable live quality entry points per [contract](contracts/worker.md) |

**Structure decision** — Keep validation outside the AI agent dependency graph. Only the worker consumes schema decisions. No new queue or SDK.

Start implementation on the dedicated target branch. Track automated checks separately and record redacted outcomes in verification.md. Apply the additive migration before starting new writers. Follow the cutover and rollback checks in the guide. No constitutional exceptions.
