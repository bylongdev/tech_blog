# Implementation Plan: Verify Summary and TL;DR Quality

**Target branch** `codex/006-verify-content-quality` | **Date** 2026-12-15 | **Spec** [006](spec.md)

## Summary

Assess newly generated pairs automatically and historical pairs only on explicit request. Keep the assessment independent of 004 generation status and 005 publication approval. The worker obtains two scorecards in one request per attempt, computes one deterministic outcome and persists it for the exact input and rubric. Verify editorial performance separately against human judgments.

## Technical Context

| Area | Decision |
| --- | --- |
| Language and platform | Node.js 22 project runtime, strict TypeScript ESM, NodeNext, pnpm workspaces and Docker Compose |
| Primary dependencies | Existing OpenAIClient and 004 model baseline gpt-4o-mini, BullMQ, Redis, shared Prisma client and PostgreSQL |
| Storage | Additive QualityAssessment migration, unique version identity and recoverable pending work. No historical backfill. |
| Testing | Controlled evaluator, isolated PostgreSQL and Redis, targeted worker type checking, separate blinded 40-case acceptance run |
| Project type | Background worker with local operator and evaluation commands |
| Performance and scale | One joint call normally, maximum three per run. Bounded dispatch, no scan of all historical articles. Initial concurrency one per worker. |
| Constraints | No backend, frontend, publication workflow, metadata grading, model-driven regeneration or new AI SDK. Shared types and persistence support worker behavior only. |

## Constitution Check

| Principle | Before design | After design |
| --- | --- | --- |
| I Confidentiality | Pass. Only evidence and generated text are needed. | Pass. ID-only deliveries, private benchmark material, bounded diagnostics. |
| II Integrity | Pass. Preserve attribution and source meaning. | Pass. Reuse verified input, isolate untrusted content, validate evidence and guard versioned writes. |
| III Availability | Pass. Quality failure must remain visible and isolated. | Pass. Durable dispatch, independent consumers, bounded retries and explicit operational errors. |
| IV Quality before display | Pass. Assess both texts independently. | Pass. No score grants publication rights. Existing approval controls remain in force. |
| V One function | Pass. One quality assessment workflow. | Pass. Historical entry and benchmark exercise the same workflow. No review or publishing interface. |

## Project Structure

### Documentation (this feature)

Phase 0 records [decisions and alternatives](research.md). Phase 1 defines the [data model](data-model.md), [worker interface](contracts/worker.md), [benchmark](contracts/benchmark.md) and [validation guide](quickstart.md).

### Source Code (repository root)

| Boundary | Planned changes |
| --- | --- |
| packages/shared | DTO/quality-assessment.dto.ts and index.ts expose assessment types and immutable rubric identity. Keep canonical input hashing in a single database helper. |
| packages/database | prisma/schema.prisma and a new migration. src/services/summary-source.service.ts sets ArticleCandidate.qualityRegistrationPending only on a winning generated write. src/services/quality-assessment.service.ts owns version keys, locks, attempt reservations, recovery and guarded persistence. |
| apps/workers/agents | Add prompts/quality-assessment.prompt.ts, quality/quality-assessment.agent.ts and quality/quality-result.validator.ts. Extend lib/openai/openai.client.ts with optional per-request controls while preserving 004 defaults. |
| apps/workers/services and jobs | services/quality/quality-scoring.service.ts computes outcomes. jobs/assess-quality.job.ts orchestrates evaluation. jobs/meta-data-extracting.job.ts requests post-commit dispatch separately from generation failures. jobs/request-quality.job.ts supports one historical candidate. |
| apps/workers/queues | quality.queue.ts publishes IDs using existing connection settings. workers/quality.worker.ts consumes claims. queue-listener.ts owns startup, periodic recovery and shutdown alongside existing listeners. Respect the AI guard in apps/workers/index.ts and standalone entry points. |
| Operations | apps/workers/jobs/benchmark-quality.job.ts runs isolated evaluation and reporting. apps/workers/checks/quality-check.ts provides controlled verification without a new test framework. Wire wk:quality:request, wk:quality:check and wk:quality:benchmark through apps/workers/package.json and package.json. Document commands and limits in README.md. |

**Structure decision** — PostgreSQL owns eligibility and the call budget, Redis delivers work, the agent validates provider output and the application computes outcomes. Hold no database lock during a provider request.

## Delivery and validation

Start implementation on the dedicated target branch. Apply the forward migration and regenerate the Prisma client before activating new workers. Drain old writers at cutover so every new 004 commit marks new pairs for post-commit registration. Activate recovery and confirm registration and Redis outage recovery before enabling normal input. Rollback pauses quality consumption and preserves assessment rows and call counts. Record any generation during rollback for explicit reconciliation.
 Freeze calibration source fingerprints and reject overlap before inference. Require explicit human defect decisions and human review of every non-pass explanation per the benchmark contract.
Verify US1 scoring first, US2 dispatch and failure isolation next, then US3 benchmark readiness and human acceptance. Track automated checks separately in the next tasks phase. Record redacted counts in specs/006-verify-content-quality/verification.md during implementation. A missing human reference set blocks editorial certification. No constitution exception is required.
