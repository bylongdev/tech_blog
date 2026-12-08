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

**Decision** — As revised on 2026-12-08, require usable title, HTTP(S) article URL, and verified publisher body. Preserve optional metadata separately and never promote it to body. Normalize accepted publisher markup once with shared helpers; preserve validated image URLs and use safe source/position/reason diagnostics.

**Rationale** — A feed can contain malformed fields or untrusted markup. The existing text helper normalizes entities and whitespace but does not sanitize HTML. The stored text must retain the meaning of available RSS content without fetching full publisher pages.

**Alternative considered** — Persisting raw markup unchanged would conflict with the Constitution’s input integrity rule.

## Preserve body provenance instead of trusting parser aliases

**Decision** — Keep feed-format and native-field provenance in the existing RSS client adapter: RSS `content:encoded` maps to `RSS_CONTENT_ENCODED`; Atom native `content` maps to `ATOM_CONTENT`. The adapter must distinguish native Atom content from RSS description exposed as `item.content` by the installed parser. Require normalized body and `bodySource` in new ingestion DTOs and persist the verified source in a nullable new column. Do not guess a historical backfill. Field presence proves origin, not completeness of the publisher's full web article.

**Rationale** — Repository inspection confirms rss-parser 3.13.0 maps RSS description into generic content and derives contentSnippet. A nonempty generic field cannot prove genuine body. Metadata substitution would violate the revised Integrity contract.

**Alternatives considered** — Add only `if (!content)`, still accepting description; fetch original web pages, which is outside scope; or label all old content as verified, losing provenance integrity.

## Share one body policy and preserve availability

**Decision** — Put pure body contracts/helpers in `packages/shared`, without infrastructure imports. Normalize raw publisher body once; expose a separate validator for stored normalized text to avoid double decoding or removing literal code text. Reject missing/unverified/empty/navigation-only body using the closed four-phrase policy from the spec. Enforce validation both before normalization output and inside the database-owned insert boundary. Drop invalid incoming entries without creating articles/candidates/jobs, log safe codes through FetchLog and operator fallback, and continue sibling entries and sources. All-invalid nonempty feeds are PARTIAL; empty feeds remain SUCCESS.

**Rationale** — Integrity requires a body gate; Availability requires isolating invalid entries; Confidentiality requires identifiers/codes rather than source text in logs. No secret, raw production fixture, or full-page request is needed.

**Alternative considered** — Reject only in summarization, which still leaves invalid new RawArticles and image work; abort the entire feed, which needlessly prevents independent valid ingestion.
