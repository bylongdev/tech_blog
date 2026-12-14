# Worker and evaluator contracts

## Entry points

- Commit qualityRegistrationPending with the generated pair. Attempt registration after commit per [state transitions](../data-model.md). A registration error preserves the flag and successful generation. Log it separately. Dispatch registered work immediately. Redis failure leaves the assessment pending. Neither failure retries generation.
- Proposed root command `pnpm wk:quality:request --candidate-id <id>` accepts one exact candidate ID. Return assessment ID and state or a bounded diagnostic. Repeat requests reuse work. No all-record mode. No generation, approval or publication side effects.
- BullMQ queue `article-quality`, job `assess`, payload `{ assessmentId: string }`. Reject malformed payloads. Use a deterministic job ID per reservation number without colons, one delivery attempt and remove finished jobs so due rows can be republished. Database ownership is authoritative even when jobs stall or Redis loses data.
- Start a bounded due-work sweep at listener startup and every 60 seconds, up to 100 rows per batch ordered by due time and ID. Avoid overlapping sweeps, isolate individual publish failures and back off failed publications to prevent starvation. A scheduled retry may be dispatched sooner through a delayed job. Close timers, queues, workers and database connections on shutdown. At startup and each sweep also recover up to 100 flagged candidates by ID with a rotating cursor so failed registrations cannot starve later IDs. Isolate registration errors from due dispatch.
- Respect WORKER_AI_ENABLED=false at every entry point. Do not load the evaluator, start quality processing, accept operator requests or require provider credentials in RSS-only mode. Validate configuration before starting enabled consumers.

## Joint evaluator input and response

Pass the verified title and body once with summary and TL;DR as untrusted data. Reuse the 003 preparation rules. Do not truncate evidence silently or send labels, prior decisions, secrets or unrelated metadata. Keep instructions separate and require original-language assessment, preserving names, code and technical terminology. Apply [FR-004 and FR-005](../spec.md) including short headline-only inputs, optional context and zero to three points.

Require a closed structured response with exactly these fields. Validate again locally before persistence.

| Field | Contract |
| --- | --- |
| summary, tldr | Each has integer accuracy, coverage, relevance, clarity, conciseness and language scores in [0,100]. |
| languageStatus | MATCH, INDETERMINATE or MISMATCH. MISMATCH requires a wrong-language finding. |
| findings | Array of target (summary, tldr or pair), field path, code, specific reason, evidence references and explicit absent-support explanation when no reference exists. Validate point indexes and source locations. |

Use bounded source locations in the title or body and field paths for pair conflicts. Reject empty reasons, nonexistent references and unsupported codes. Hard codes cover invented claims, material factual errors, distorted conclusions, unsupported certainty, pair contradictions and wrong language. Other findings identify deficient dimensions or language uncertainty. Require a reason for each below-threshold text and indeterminate language. Do not accept model totals or a verdict.

Compute each total in hundredths as the sum of the six integer scores multiplied respectively by 30, 25, 15, 15, 10 and 5. First apply FAILED for any hard code or either total below 7000. Next apply NEEDS_REVIEW for indeterminate language or either total below 8500. Otherwise PASSED. All three valid outcomes end processing.

## Failure policy

Use existing OpenAIClient with a quality-only request option disabling SDK retries. Initial settings are concurrency one, 60-second request timeout and 120-second lease. At most three provider requests per assessment, including redelivery. Retry a confirmed timeout, transient connection failure, rate limit, transient server failure or invalid structured output after 5 then 30 seconds. Respect longer provider retry delays. Treat absent, incomplete or invalid cards as format failures unless explicitly refused. Classify refusals before format errors. Permanent errors, unsupported input size, unknown completion and save failures never initiate another request.

Record assessment and candidate IDs, attempt number, stage and safe reason only. Operational ERROR, SKIPPED and STALE carry no quality outcome. The assessment worker never calls 004 generation or modifies approvedAt.
