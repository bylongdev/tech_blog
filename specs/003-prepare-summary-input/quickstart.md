# Verify Required-body Summary Input

This guide describes checks to run after implementation, not completed evidence. First implement and verify [001's body revision](../001-rss-ingestion/tasks.md), T014–T021, on its dedicated branch. Historical optional-body checks do not satisfy this prerequisite. Then implement 003 on its own branch with synthetic fixtures and disposable PostgreSQL/Redis. No production data or real model request is required.

## Setup and migration checks

1. Follow the [README infrastructure runbook](../../README.md); reuse `pnpm install`, `docker compose up -d postgres redis`, `pnpm db:generate`, and `pnpm db:migrate` only against the disposable environment.
2. Apply 001's body-source migration before 003's candidate-rejection migration. Verify fresh and upgraded databases preserve raw/candidate IDs, raw content/URLs, relationships, and existing statuses. Historical bodySource stays null; new rejection fields stay null until rejected. Generate Prisma types without editing generated code.
3. Use a temporary fixture harness with the existing `pnpm exec tsx <harness-path>` and `node:assert/strict`. The verification tasks author that harness; it is not an existing package script. Keep any verification changes independently reviewable and add no framework/permanent suite unless requested.
4. For pure preparation tests, import only the helper/shared contracts with AI/database/Redis credentials unset. For worker integration, replace the existing agent boundary with a recording schema-valid stub and block outbound AI requests. Existing AI-enabled construction may need a synthetic non-secret key; it must never be sent to a provider. No source-publisher page request is allowed.
5. Use synthetic title `Northwind releases Tool 2.4`, link `https://publisher.example/articles/tool-2.4?ref=rss`, body `Tool 2.4 adds offline search.`, and a valid 001 bodySource. Verify both RSS_CONTENT_ENCODED and ATOM_CONTENT. For legacy/bypass tests, seed historical/null-provenance or intentionally invalid candidate fixtures directly into the disposable database; this must not bypass the real ingestion service in production.

## Acceptance matrix

| Scenario | Fixture/check | Expected evidence |
| --- | --- | --- |
| US1.1 | Genuine body with accepted source, title, and link | Ready body-only result; original title/link/text exact; source and body origin identified. |
| US1.2 | Same valid body plus a different publisher description on the stored raw row | Agent receives body evidence only; description/snippet never enter preparation/model input. |
| US1.3 | Short substantive body; mixed `Tool 2.4 adds offline search. Read more.`; already-normalized literal code/entities | Ready result without length threshold, lost literal text, second stripping/decoding, or input mutation. |
| US2.1 | Missing/null body with title and description present | MISSING_BODY, no selected input, zero model calls, no title-only/description result. |
| US2.2 | Verified-origin whitespace body and each supported navigation-only body | EMPTY_BODY or NAVIGATION_ONLY_BODY as appropriate; no generated output or AI call. Raw markup-only negatives are checked at 001 admission, not accepted as normalized 003 input. |
| US2.3 | Historical nonempty content with null/unsupported body origin, including simulated description-derived text | UNVERIFIED_BODY; no guessed backfill, substitution, or model call. |
| US3.1 | Eligible invalid candidate with partial generated summary/TL;DR from an earlier failed attempt | Atomic REJECTED plus reason/time, cleared generated summary/TL;DR, unchanged raw data, safe diagnostic context, never EXTRACTED. |
| US3.2 | Repeat/concurrent rejection and recovery scan; already-completed candidate | Original reason/time stable, zero repeated AI calls/requeues, no overwrite of completed state, no historical row deletion. |
| US3.3 | Read/model/output-write/rejection-write/status/logging failures and an independent valid job | Operational failures stay visible without false successful outcomes; independent valid processing completes. A logging exception does not erase a committed rejection and remains an observable delivery failure; a failed rejection write cannot be acknowledged as durable. |

For US2 reason ordering, evaluate missing body first, then origin, then normalized text usability. Malformed required fields/types and missing candidate/relation are explicit input/operational errors, not fabricated body-domain outcomes.

## Shared policy and confidentiality boundaries

- Exercise exactly Read more, Continue reading, Read full article, Read the full article, case/whitespace variations, repeated phrases, and each allowed separator `. , ; : ! ? … › » →` in verified normalized text. Other text outside the bounded whole-field policy remains eligible only with verified body provenance. Keep substantive mixed text and one-word bodies usable.
- Verify literal normalized body such as `Use <T> and &lt;literal&gt; in code.` is returned unchanged: preparation does not repeat ingestion cleaning/decoding. Verify original title/link punctuation, Unicode, and casing stay exact.
- Capture diagnostics for rejection and all injected failures. They may contain IDs, stage, and stable codes only, never source body, publisher descriptions, prompts, model responses, secrets, or sensitive URLs. The affected metadata persistence path must no longer dump complete metadata.
- Confirm new read/rejection queries are owned by `packages/database/src/services/summary-source.service.ts`, the worker delegates, and the agent imports only the relocated `apps/workers/agents/prompts/meta-data-extracting.prompt.ts`. No duplicate metadata prompt remains.

## Queue, recovery, and combined boundary checks

Use the real extraction consumer/job through the harness or isolated `pnpm wk:queue:listen`. Keep unrelated embedding queues empty and close listeners/connections in cleanup. Preserve queue extracting, job meta_extracting, legacy rawArticleId carrying candidate ID, and deterministic extract-<candidateId> identity.

Deliver initial, recovery, and legacy messages with stale content snapshots. All use the committed body/source marker. A legacy payload cannot establish provenance. Terminal REJECTED rows do not requeue; a failed source read or rejection write remains a failure with safe context. Test duplicate/concurrent terminal transitions and completed-state protection against the database-owned conditional operation.

Perform one combined ingestion-to-preparation smoke check after both revisions: a description-only feed entry creates no new raw/candidate/AI work and logs its rejection; a genuine native body creates a body-qualified row and reaches ready processing; a manually seeded historical null-provenance row is retained but its candidate is rejected without AI. Verify valid siblings and another source still progress. Reuse 001's recorded detailed admission evidence rather than rerunning every passed case without a relevant change.

## Repository checks and evidence

Run `pnpm be:typecheck` for shared/backend compatibility and the focused strict worker/database compiler invocation in [tasks.md](tasks.md). Record existing fresh/upgrade migration and Prisma generation evidence. Run `git diff --check`. Backend checking alone does not cover worker code; compile success does not establish runtime input safety.

Record commands, case results, model-call counts, rejected/stored counts, safe diagnostic checks, migration outcomes, and unresolved blockers in `verification.md`. Do not mark required-body runtime checks, full CIA compliance, or AI summary display approval passed from a document review. The completed implementation's actual results are recorded in [verification.md](verification.md).
