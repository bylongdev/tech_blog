# Research and Decisions

## Preserve the existing RSS cycle

**Decision** — Keep the enabled-RSS filter, existing parser, and startup run followed by a five-minute delay after completion. Apply the 20-entry cap before validation, in feed order. Skipped entries leave unused capacity in that window.

**Rationale** — This matches the clarified behavior and most of the current worker. The parser path currently supplies empty strings for missing fields and can fail a whole feed when encoded HTML is absent. Treat each entry independently and record a reason when it is unusable.

**Alternative considered** — A new scheduler or fetching replacement would add scope without improving the agreed outcome.

## Separate feed metadata from article identity

**Decision** — Store the optional publisher GUID and a separate effective identity. Use `guid:<GUID>` when present and `url:<original URL>` otherwise. Enforce uniqueness on the source and effective identity, and preserve stored records when the key is encountered again.

**Rationale** — The current table has a globally unique `link` and a source-and-GUID key. The fetcher substitutes an empty GUID, so unrelated entries without GUIDs can share a key. Repository inspection found no application lookup that needs an exclusively unique URL. The scoped key lets each record retain its own publisher attribution.

**Alternative considered** — Writing fallback URLs into the GUID field would make publisher metadata ambiguous. Keeping global URL uniqueness would suppress valid records from other sources.

## Keep raw storage usable with AI disabled

**Decision** — Add `WORKER_AI_ENABLED` with the existing AI-enabled behavior as the default. In RSS-only mode, the worker must load without constructing OpenAI clients or starting AI consumers. Store normalized articles and report raw-storage results before optional AI handoff.

**Rationale** — The current worker imports a queue listener that initializes AI services during module loading. The current persistence path also combines storage and queue outcomes. The mode makes the no-AI acceptance scenario reproducible through the normal worker entry point.

**Alternative considered** — Supplying a fake OpenAI key would leave the AI client and queues initialized. A second worker entry point would duplicate scheduling and setup.

## Normalize before storage

**Decision** — Require a usable title and HTTP(S) article URL. Preserve available source metadata, represent missing optional values as absent, and store cleaned article text rather than unsanitized feed markup. Preserve existing optional image URLs that pass URL validation. Use safe source identifiers and rejection reasons in diagnostics.

**Rationale** — A feed can contain malformed fields or untrusted markup. The existing text helper normalizes entities and whitespace but does not sanitize HTML. The stored text must retain the meaning of available RSS content without fetching full publisher pages.

**Alternative considered** — Persisting raw markup unchanged would conflict with the Constitution’s input integrity rule.
