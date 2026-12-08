# Worker Ingestion Contract

- **Entry point** — `pnpm wk:dev` starts the existing worker. Ingestion runs at startup. The next cycle starts five minutes after the previous cycle ends.
- **Configuration** — Read registered sources. Consider the first 20 entries returned by each enabled RSS feed in feed order. Skip HTML sources and disabled sources.
- **AI mode** — Set `WORKER_AI_ENABLED=false` for RSS-only operation. The worker stores standardized records without AI credentials and skips AI consumers, producers, and candidate requeueing. The default preserves the existing AI-enabled workflow.
- **Output** — Standardized records in `RawArticle` become available as soon as persistence succeeds. See [data model](../data-model.md) for required fields, identity, and fetch outcomes.
- **Body gate (2026-12-08 revision)** — Store only entries with verified publisher article content and a usable normalized body. RSS encoded article content and Atom content are accepted origins; RSS description, Atom summary, snippets, titles, and ambiguous generic content aliases cannot replace them. Preserve provenance as `bodySource`. Apply the same guard at normalization and persistence, with AI on or off.
- **Drop and log** — Missing/unverified/empty/navigation-only body yields no new RawArticle, candidate, or AI delivery. Report its stable reason code and source/position in FetchLog/operator logs, mark a rejected nonempty feed PARTIAL, and continue valid entries. If log persistence fails, report through operator logs. Historical data is retained; no automatic deletion or provenance backfill occurs.
- **Failure behavior** — Report malformed items and source failures and continue with valid entries and independent sources. An empty feed is a successful fetch with zero entries.

The feature uses the existing worker entry point and storage boundary. No new HTTP API or UI is needed.
