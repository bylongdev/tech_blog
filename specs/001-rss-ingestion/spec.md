# Feature Specification: RSS Article Ingestion

**Feature Branch** — `codex/001-rss-ingestion`

**Created** — 2026-12-04

**Status** — Draft

**Revision** — 2026-12-08: body is mandatory. Earlier completed verification does not establish compliance with this revised rule; the completed revision tasks and current evidence are in [tasks.md](tasks.md) and [verification.md](verification.md).

**Input** — Phase 1 of the [Tech Blog Project Brief](../../document/project-brief.md) and the project owner's request to fetch articles from configured RSS sources and standardize the resulting data.

## Clarifications

### Session 2026-12-04

- Q: How many entries should Phase 1 consider per RSS feed in a single run? → A: At most the first 20 entries from each feed, in the order returned by the publisher.
- Q: How should ingestion handle an RSS entry with a usable title and original URL but no feed identifier (GUID)? → A: Store the entry and use its original URL as the fallback identifier within that source.
- Q: When should Phase 1 RSS ingestion run? → A: Run when the worker starts, then wait five minutes after the entire worker cycle ends before starting the next one.
- Q: How should ingestion handle an entry whose source and GUID match a stored article but whose title or content changed? → A: Keep the stored article and skip the repeated entry.

### Session 2026-12-08

- Q: May an entry without an article body be stored or replaced with description/title? → A: No. Require a usable publisher body, drop the entry before creating a RawArticle or candidate, log the reason, and continue other entries. This requirement also applies to the earlier title/link and GUID scenarios.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ingest articles from configured RSS feeds (Priority: P1)

As the project owner, I can run ingestion against my configured RSS sources and get standardized article records ready for downstream processing.

**Why this priority** — Producing consistent article records is the first usable outcome of Phase 1.

**Independent Test** — Run ingestion with a known RSS sample, a second RSS source that fails, and a configured HTML source. Inspect the resulting article records and source outcomes without running downstream AI processing.

**Acceptance Scenarios**

1. **Given** an enabled RSS source with a feed URL and valid entries containing usable publisher bodies, **when** ingestion runs, **then** the system stores the agreed article format with source attribution, original titles/links, cleaned bodies, and their verified publisher body origins.
2. **Given** an entry with required title, link, and usable publisher body that omits optional metadata, **when** it is standardized, **then** the record preserves available values and represents missing optional fields as absent. Body is not optional metadata.
3. **Given** a disabled RSS source or a source configured as HTML, **when** ingestion runs, **then** it makes no fetch request for that source.
4. **Given** an eligible RSS source with a missing URL or a feed that cannot be fetched, **when** ingestion runs, **then** the failure is recorded for that source and the remaining eligible sources are processed.
5. **Given** that an entry from the same source and with the same GUID has already been stored, **when** it appears again with a different title or content, **then** ingestion keeps the stored record unchanged and creates no additional record for that entry.
6. **Given** an entry has a usable title, original URL, and publisher body but no GUID, **when** ingestion runs, **then** it stores the entry using its original URL as the fallback identifier within that source. A later run seeing the same entry without a GUID keeps the existing record unchanged and creates no additional record.
   If the entry later gains or loses its GUID while its source and original URL stay the same, ingestion also keeps the existing record unchanged.
7. **Given** AI processing is disabled, **when** ingestion runs successfully, **then** its standardized records are available for downstream processing.
8. **Given** an RSS feed returns more than 20 entries, **when** ingestion runs, **then** it considers only the first 20 entries in feed order.
9. **Given** the worker starts, **when** the ingestion service is ready, **then** ingestion begins and the next cycle starts five minutes after the entire previous worker cycle ends.
10. **Given** an entry has a valid title/link and a description but no publisher body, **when** ingestion runs, **then** it creates no RawArticle, candidate, or AI job for that entry, records a missing-body reason, and continues processing valid entries.
11. **Given** a publisher body becomes empty after cleaning or contains only supported navigation prompts, **when** ingestion runs, **then** it drops the entry before persistence and logs the corresponding reason without using description or title as replacement content.
12. **Given** a parser exposes RSS description through a generic content field or supplies a generated snippet, **when** the original entry has no accepted publisher body field, **then** ingestion rejects it as lacking verified body provenance even if the generic text is nonempty.

### Edge Cases

- An empty feed produces no article records and is a successful fetch.
- An entry without a usable title or original URL is skipped and reported with the reason. Other valid entries in the same feed can still be ingested.
- An accepted publisher body comes from the RSS entry's encoded article-content field or the Atom entry's content field, with its feed format and original field verified. RSS description, Atom summary, generated snippets, title, and a parser's ambiguous generic content alias do not establish body provenance. Presence of an accepted body field does not promise the publisher supplied the entire original web page.
- Clean untrusted body markup before checking usability. Missing/null/blank, whitespace/markup-only, and supported navigation-only bodies are rejected. Short substantive bodies remain valid without a word-count threshold.
- Supported navigation prompts are the closed set "Read more", "Continue reading", "Read full article", and "Read the full article". Ignore case and normalize whitespace; a whole field containing only one or more complete phrases surrounded/separated by whitespace or `. , ; : ! ? … › » →` is navigation-only. Mixed substantive text remains eligible; general-language navigation classification is outside this feature.
- Drop means skip the incoming entry before persistence, not delete historical rows. Existing content with unknown body origin is not automatically relabeled as verified. Repeated source identities and previously stored raw data remain unchanged.
- Every rejected entry has a safe reason and source/entry-position context. A fetched feed containing rejected entries is PARTIAL, including when none are stored; an empty feed is SUCCESS. If FetchLog cannot be written, emit an operator-log error and rejection context and continue independent work. Do not log body text, credentials, or sensitive URLs.
- The configured source type determines whether ingestion attempts to fetch a source, including when its URL suggests a different type.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** — The system MUST read the existing source configuration and fetch only enabled sources configured as RSS with a usable feed URL. Each run MUST consider at most the first 20 entries per feed, in feed order.
- **FR-002** — The system MUST require a usable title, original URL, and verified publisher body before storing a new entry. Clean and preserve the body's factual meaning and record its publisher-field origin. Description, summary, snippet, and title MUST NOT substitute for body. Preserve attribution, publisher GUID when present, and other optional metadata; represent missing optional metadata as absent.
- **FR-003** — The system MUST drop unusable entries before RawArticle persistence or candidate/AI handoff, report a safe reason for each entry and source-level failure, and continue processing valid entries and independent sources. FetchLog and operator-log behavior MUST follow Edge Cases.
- **FR-004** — The system MUST identify entries within each source by the publisher-provided GUID when present and by the original URL when the GUID is absent. Keep the existing record unchanged when the identifier recurs, or when the same source and original URL recur with a GUID on only one of the two entries.
- **FR-005** — The system MUST make standardized records available without waiting for AI-generated content.
- **FR-006** — The system MUST start ingestion when the worker starts and delay each subsequent run for five minutes after the entire previous worker cycle ends.
- **FR-007** — The system MUST verify body origin against the accepted publisher fields and apply the same body-usability policy before normalization output and at the persistence boundary. It MUST reject missing, unverified, empty-after-cleaning, and supported navigation-only bodies, even in AI-disabled mode. It MUST NOT infer provenance from nonempty historical content or an ambiguous parser alias.

### Key Entities *(include if feature involves data)*

- **Configured source** — A publisher source with a stable identifier, feed URL, configured type, and enabled status.
- **Standardized article** — An accepted entry with source attribution, original title/link, required cleaned publisher body and its verified origin, optional GUID, and available metadata. Its source-scoped identity uses GUID when present or original URL otherwise.
- **Rejected entry** — An incoming entry that fails required data checks; it contributes a safe rejection reason and no stored article, candidate, or AI job.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** — Every body-qualified valid entry among the first 20 returned by each enabled RSS feed produces a stored record with matching attribution, original title/link, cleaned body, and verified body origin.
- **SC-002** — A mixed-source test run records the failing source, processes the reachable RSS source, and makes zero fetch attempts for disabled RSS or HTML sources.
- **SC-003** — A repeat run creates zero additional records and preserves existing records for repeated source-scoped identities. The sample covers GUIDs, URL fallbacks, edited titles, and both directions of a same-source, same-URL GUID transition.
- **SC-004** — With AI processing disabled, each valid sample entry within the per-feed limit is still available as a standardized article record.
- **SC-005** — When a test feed returns more than 20 valid entries, the run considers exactly its first 20 entries.
- **SC-006** — A scheduling test verifies startup ingestion and a five-minute delay between the end of one worker cycle and the start of the next.
- **SC-007** — Every missing, unverified, empty-after-cleaning, and supported navigation-only body fixture produces zero new RawArticles, candidates, and AI jobs, with its safe rejection reason observable. All four navigation phrases and their matching variants are covered; valid siblings still store successfully.
- **SC-008** — Description-only RSS entries and snippet-only parser outputs are never accepted as body. Genuine encoded RSS and Atom content fixtures are accepted with the correct body origin; existing unverified rows are not silently backfilled or deleted.

## Assumptions

- The existing registry and registered source settings are the starting point. Source inventory changes and a source-management interface are outside this specification.
- Body and its verified origin are required for new articles; descriptions and other publisher metadata remain optional. The technical plan defines storage and compatibility with historical nullable rows.
- Standardization uses content and metadata supplied by the RSS feed. HTML page extraction, AI-assisted identification of content blocks, summarization, cross-source duplicate filtering, and the reading interface are outside this specification.
