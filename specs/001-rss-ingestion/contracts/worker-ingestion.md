# Worker Ingestion Contract

- **Entry point** — `pnpm wk:dev` starts the existing worker. Ingestion runs at startup. The next cycle starts five minutes after the previous cycle ends.
- **Configuration** — Read registered sources. Consider the first 20 entries returned by each enabled RSS feed in feed order. Skip HTML sources and disabled sources.
- **AI mode** — Set `WORKER_AI_ENABLED=false` for RSS-only operation. The worker stores standardized records without AI credentials and skips AI consumers, producers, and candidate requeueing. The default preserves the existing AI-enabled workflow.
- **Output** — Standardized records in `RawArticle` become available as soon as persistence succeeds. See [data model](../data-model.md) for required fields, identity, and fetch outcomes.
- **Failure behavior** — Report malformed items and source failures and continue with valid entries and independent sources. An empty feed is a successful fetch with zero entries.

The feature uses the existing worker entry point and storage boundary. No new HTTP API or UI is needed.
