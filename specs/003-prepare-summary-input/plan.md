# Implementation Plan: Prepare Summary Input from Required Body

- **Branch** — `codex/003-prepare-summary-input`, based on verified ingestion checkpoint `20f33e7` from `codex/001-required-body`.
- **Date** — 2026-12-08
- **Spec** — [Required-body summary input](spec.md)
- **Status** — Implemented; all 21 tasks and targeted acceptance checks, including recovery-race and code-review follow-up, are complete. See [verification evidence](verification.md).

## Summary

Prepare only body-based input from committed articles. The prerequisite ingestion revision under feature 001 rejects invalid incoming entries before raw persistence, records genuine publisher-body origin, and shares pure normalized-body validation. Feature 003 rechecks that invariant at consumption time, rejects invalid/unverified historical input visibly, and never substitutes description/title.

The worker delegates retrieval and terminal rejection writes to `SummarySourceService` in `packages/database`. A pure worker helper maps the stored fields to a ready/rejected result using shared body validation. Only ready results reach the existing metadata agent. A rejected candidate is atomically marked `REJECTED` with a reason/time and cleared generated summary/TL;DR; raw data is retained. Recovery excludes terminal rejections. Move only the affected metadata prompt to `agents/prompts/`.

## Technical Context

| Area | Design |
| --- | --- |
| Runtime | Existing Node.js 22 worker, strict TypeScript ESM/NodeNext, `.js` local imports, pnpm workspaces |
| Prerequisite | Implement and verify feature 001 T014–T021 on its own revision branch. `RawArticle.bodySource` and shared body policy come from that revision. |
| Shared contracts | `ArticleBodySource` and body reason codes/helpers from 001; new summary input/result DTOs in `packages/shared/DTO/summary-input.dto.ts` |
| Storage | Read candidate state and related raw ID/source ID/title/link/content/bodySource through the database package. Add terminal candidate `REJECTED`, nullable rejectionReason/rejectedAt, and a new forward migration. No historical body-source backfill or row deletion. |
| Dependencies | Existing Prisma/PostgreSQL, BullMQ/Redis, and OpenAI client. Reuse shared body policy; no new AI SDK, HTML fetcher, test framework, or external runtime dependency. |
| Performance | One narrow committed-source read per delivery; local validation scales with stored text. Invalid input makes zero model calls. No new throughput SLA. |
| Verification | Nine acceptance scenarios, controlled parser/ingestion evidence from 001, pure preparation harness, disposable persistence/queues, model-call stub, failure injection, and targeted compiler checks. Root test remains a placeholder. |
| Scope | Downstream input preparation/rejection and necessary existing-agent integration. Upstream normalization remains owned by 001. No summary display approval or broad migration of unrelated services. |

## Constitution Check

Pre-design and post-design gates passed. Targeted implementation checks also passed; [verification evidence](verification.md) records their scope and limits. This does not certify the entire application's CIA posture or approve generated summaries for display.

| Principle | Design obligation |
| --- | --- |
| I. Confidentiality | Read only required fields; log identifiers/codes rather than body, prompts, model responses, secrets, or sensitive URLs; use synthetic fixtures. |
| II. Integrity | Genuine body provenance is mandatory; description/title never substitute; no guessed legacy repair; validate normalized text without destructive second cleaning. Rejected partial generated summary/TL;DR are cleared. |
| III. Availability and Resilience | Log invalid input and persist terminal rejection, distinguish operational failure from domain rejection, exclude rejected candidates from automatic retries, and continue independent jobs. |
| IV. Summary Quality Before Display | No new approval/display path; input readiness and generated output persistence do not approve summaries for display. |
| V. One Function at a Time | Ingestion body enforcement is a separate 001 revision and prerequisite. 003 prepares/rejects already-ingested input on its own branch and verifies its own scenarios. |

All new retrieval/rejection queries remain in `packages/database`. Prompt instructions reside under `agents/prompts/`. No constitution exception is proposed.

## Project Structure

### Documentation

- [Research and decisions](research.md)
- [Data model](data-model.md)
- [Preparation/worker contract](contracts/summary-input.md)
- [Verification guide](quickstart.md)
- [Implementation tasks](tasks.md)

### Source Code

| Path | Planned work |
| --- | --- |
| `packages/shared/DTO/summary-input.dto.ts`, `packages/shared/index.ts` | Define input plus discriminated ready/rejected results; import existing body-origin/reason contracts from the revised 001 implementation. No description/title-only result. |
| `packages/database/prisma/schema.prisma`, new `packages/database/prisma/migrations/` entry | Add candidate `REJECTED` and nullable rejectionReason/rejectedAt. Preserve existing data, IDs, statuses, and ingestion migration history. Generate/validate clients and upgrade. |
| `packages/database/src/services/summary-source.service.ts` | Read committed source/state and own atomic eligible-to-REJECTED transition with reason/time, clearing generated summary/TL;DR. Use shared Prisma client and conditional state guards. |
| `apps/workers/utils/helpers/prepare-summary-input.helper.ts` | Pure body-only preparation; reuse the shared normalized-body validator. No infrastructure/model imports, second entity decode/tag stripping, or source substitution. |
| `apps/workers/services/extracting/meta-data-extracting.service.ts` | Inject/delegate to database-owned retrieval/rejection service; retain normal successful metadata persistence. Ensure affected diagnostics do not dump metadata/model output. |
| `apps/workers/jobs/meta-data-extracting.job.ts`, `apps/workers/queues/workers/extracting.worker.ts` | Resolve candidate ID from legacy envelope, ignore content snapshot, branch on ready/rejected, persist/log rejection before completing its delivery, and mark only successfully generated/persisted input EXTRACTED. |
| `apps/workers/jobs/requeue-stuck-candidates.job.ts` and the initial producer in `apps/workers/services/crud/save-articles.service.ts` | Delegate recovery reads and conditional handoff-state changes to the database service. Keep reconciliation eligible-only and exclude REJECTED; delayed producer writes cannot resurrect terminal/completed work. Preserve deterministic identities and payloads. |
| `apps/workers/agents/extracting/meta-data-extracting.agent.ts`, `apps/workers/agents/prompts/meta-data-extracting.prompt.ts` | Relocate the metadata prompt, update its import, accept only ready body input, and serialize body/title/link/origin as untrusted source evidence. Retain existing model/client/output schema. |
| `README.md` | Document mandatory body, upstream drop/log, downstream terminal rejection, prerequisite migration order, and absence of description/title substitution. |

## Delivery and Validation

1. Complete the 001 body gate/provenance/shared-validator revision and its evidence before 003 implementation integration.
2. Add 003 contracts and forward candidate-state migration, then implement valid body preparation and existing-agent integration.
3. Implement explicit rejection preparation and database-owned terminal outcome before enabling mixed or legacy queue consumption.
4. Verify all nine scenarios, legacy/recovery compatibility, zero rejected-input model calls, safe logging, migration preservation, and failure isolation. Record actual results in `verification.md`; planning itself passes no runtime checks.
