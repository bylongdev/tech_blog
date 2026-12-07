# Feature Specification: RSS Article Ingestion

**Feature Branch** — `codex/001-rss-ingestion`

**Created** — 2026-12-04

**Status** — Draft

**Input** — Phase 1 of the [Tech Blog Project Brief](../../document/project-brief.md) and the project owner's request to fetch articles from configured RSS sources and standardize the resulting data.

## Clarifications

### Session 2026-12-04

- Q: How many entries should Phase 1 consider per RSS feed in a single run? → A: At most the first 20 entries from each feed, in the order returned by the publisher.
- Q: How should ingestion handle an RSS entry with a usable title and original URL but no feed identifier (GUID)? → A: Store the entry and use its original URL as the fallback identifier within that source.
- Q: When should Phase 1 RSS ingestion run? → A: Run when the worker starts, then wait five minutes after the entire worker cycle ends before starting the next one.
- Q: How should ingestion handle an entry whose source and GUID match a stored article but whose title or content changed? → A: Keep the stored article and skip the repeated entry.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ingest articles from configured RSS feeds (Priority: P1)

As the project owner, I can run ingestion against my configured RSS sources and get standardized article records ready for downstream processing.

**Why this priority** — Producing consistent article records is the first usable outcome of Phase 1.

**Independent Test** — Run ingestion with a known RSS sample, a second RSS source that fails, and a configured HTML source. Inspect the resulting article records and source outcomes without running downstream AI processing.

**Acceptance Scenarios**

1. **Given** an enabled RSS source with a feed URL and valid entries, **when** ingestion runs, **then** the system fetches the feed and stores the entries in the agreed article format with their source attribution, titles, and original links.
2. **Given** a valid entry that omits optional metadata, **when** it is standardized, **then** the record preserves the available values and represents the missing fields as absent.
3. **Given** a disabled RSS source or a source configured as HTML, **when** ingestion runs, **then** it makes no fetch request for that source.
4. **Given** an eligible RSS source with a missing URL or a feed that cannot be fetched, **when** ingestion runs, **then** the failure is recorded for that source and the remaining eligible sources are processed.
5. **Given** that an entry from the same source and with the same GUID has already been stored, **when** it appears again with a different title or content, **then** ingestion keeps the stored record unchanged and creates no additional record for that entry.
6. **Given** an entry has a usable title and original URL but no GUID, **when** ingestion runs, **then** it stores the entry using its original URL as the fallback identifier within that source. A later run seeing the same entry without a GUID keeps the existing record unchanged and creates no additional record.
   If the entry later gains or loses its GUID while its source and original URL stay the same, ingestion also keeps the existing record unchanged.
7. **Given** AI processing is disabled, **when** ingestion runs successfully, **then** its standardized records are available for downstream processing.
8. **Given** an RSS feed returns more than 20 entries, **when** ingestion runs, **then** it considers only the first 20 entries in feed order.
9. **Given** the worker starts, **when** the ingestion service is ready, **then** ingestion begins and the next cycle starts five minutes after the entire previous worker cycle ends.

### Edge Cases

- An empty feed produces no article records and is a successful fetch.
- An entry without a usable title or original URL is skipped and reported with the reason. Other valid entries in the same feed can still be ingested.
- The configured source type determines whether ingestion attempts to fetch a source, including when its URL suggests a different type.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** — The system MUST read the existing source configuration and fetch only enabled sources configured as RSS with a usable feed URL. Each run MUST consider at most the first 20 entries per feed, in feed order.
- **FR-002** — The system MUST standardize and store feed entries with a usable title and original URL. Preserve these fields, source attribution, the publisher-provided GUID when present, and the available article content and metadata in the agreed article format. Represent missing optional metadata as absent.
- **FR-003** — The system MUST report unusable entries and source-level failures while continuing to process the remaining valid entries and independent sources.
- **FR-004** — The system MUST identify entries within each source by the publisher-provided GUID when present and by the original URL when the GUID is absent. Keep the existing record unchanged when the identifier recurs, or when the same source and original URL recur with a GUID on only one of the two entries.
- **FR-005** — The system MUST make standardized records available without waiting for AI-generated content.
- **FR-006** — The system MUST start ingestion when the worker starts and delay each subsequent run for five minutes after the entire previous worker cycle ends.

### Key Entities *(include if feature involves data)*

- **Configured source** — A publisher source with a stable identifier, feed URL, configured type, and enabled status.
- **Standardized article** — An ingested feed entry in the common article format, with source attribution, title, original URL, publisher-provided GUID when available, and any available content and metadata. Its identifier within the source is the GUID if present or the original URL otherwise.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** — Every valid entry among the first 20 returned by each enabled RSS feed in the agreed test sample produces a stored record that matches the agreed article format. Source attribution, titles, and original links match the inputs.
- **SC-002** — A mixed-source test run records the failing source, processes the reachable RSS source, and makes zero fetch attempts for disabled RSS or HTML sources.
- **SC-003** — A repeat run creates zero additional records and preserves existing records for repeated source-scoped identities. The sample covers GUIDs, URL fallbacks, edited titles, and both directions of a same-source, same-URL GUID transition.
- **SC-004** — With AI processing disabled, each valid sample entry within the per-feed limit is still available as a standardized article record.
- **SC-005** — When a test feed returns more than 20 valid entries, the run considers exactly its first 20 entries.
- **SC-006** — A scheduling test verifies startup ingestion and a five-minute delay between the end of one worker cycle and the start of the next.

## Assumptions

- The existing registry and registered source settings are the starting point. Source inventory changes and a source-management interface are outside this specification.
- The technical plan will confirm how the existing article format represents optional data and where to report skipped entries.
- Standardization uses content and metadata supplied by the RSS feed. HTML page extraction, AI-assisted identification of content blocks, summarization, cross-source duplicate filtering, and the reading interface are outside this specification.
