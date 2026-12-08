# Required-body Preparation and Worker Contract

## Preparation boundary

`prepareSummaryInput(input: PrepareSummaryInputDto): PreparedSummaryInputResult` returns ready body input or an explicit body rejection. It has no database, queue, model, environment, or network side effects and must import without credentials. Types, reason ordering, and durable fields are defined in the [data model](../data-model.md).

Ready input preserves original title/link and normalized body text and includes verified publisher-body origin. There are no description-based or title-only result variants. No model call, summary, or TL;DR is produced for missing/unverified/empty/navigation-only body. Do not decode entities or strip normalized body again; reuse the shared validation delivered by the [001 body revision](../../001-rss-ingestion/spec.md).

## Delivery compatibility

Keep queue `extracting`, job `meta_extracting`, deterministic job ID `extract-<candidateId>`, and legacy payload key rawArticleId, which carries the candidate ID. The historical content snapshot is ignored as evidence and cannot establish body origin. Both initial and recovery producers keep their existing envelope. Resolve committed source/state through the database-owned `SummarySourceService`, delegated by the worker extraction service.

Only eligible QUEUED/FAILED candidate processing is changed. A known REJECTED delivery is already terminal and makes no model call; completed/unrelated-stage rows are not overwritten or replayed. Do not delete historical rows, repair origin by guesswork, or create replacement articles to handle invalid source data.

## Domain rejection versus operational failure

A body rejection has exactly one safe shared code: MISSING_BODY, UNVERIFIED_BODY, EMPTY_BODY, or NAVIGATION_ONLY_BODY. Persist status REJECTED, reason, and rejectedAt together, clearing any partial generated summary/TL;DR while preserving raw data. Only then acknowledge the invalid delivery as handled. Do not mark EXTRACTED or use FAILED as a permanent-input substitute that automatic reconciliation would retry forever.

Missing candidate/relation, unexpected malformed input, database errors, model errors, failed successful-output writes, and failed rejection writes remain visible failures. Do not turn infrastructure failure into a missing-body result. Conditional rejection writes cannot overwrite completed/rejected rows. A rejected candidate is excluded from automatic recovery and retains its original terminal reason/time across repeated deliveries.

## Operational diagnostics

Log candidate ID, raw article ID, source ID, stage, and safe reason code as available. Do not log publisher text, URLs containing sensitive values, prompts, model responses, credentials, or database connection strings. Replace full metadata dumping in the affected extraction persistence path with safe identifiers. If rejection persistence fails, log the stage/candidate safely and propagate the failure; do not claim rejection was saved. Independent valid jobs must still progress.

Upstream rejection is owned by 001: drop invalid entries before raw/candidate/AI/image work and record source/entry-position reason through FetchLog/operator fallback. Downstream rejection retains historical raw rows and records candidate outcome; it does not retroactively rewrite FetchLog history.

## Agent integration

Only a ready body result enters the existing metadata agent. The agent owns structured source/title/link/body-origin/text serialization; publisher fields remain untrusted evidence and the link is attribution, not permission to fetch a page or infer facts. Move only the affected metadata prompt from the old lib/prompts directory to `apps/workers/agents/prompts/meta-data-extracting.prompt.ts` and update its `.js` import. Retain the current model/client/output schema and valid-body behavior.

Existing AI-enabled startup requirements remain unchanged. Pure preparation and rejected-input fixtures require no real AI calls. Passing input preparation does not approve generated summaries for display.

## Deployment dependency

Apply and verify 001's required-body/provenance migration and worker changes before enabling 003. Then apply 003's forward candidate-rejection migration and regenerate the Prisma client before the new consumer starts. Existing bodySource null rows are unverified, not automatically repaired. Keep migrations forward-only and maintain separate feature branches/evidence for ingestion and preparation.
