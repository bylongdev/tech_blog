# Feature Specification: Prepare Summary Input

**Feature Branch**: To be assigned before implementation

**Created**: 2026-12-07

**Status**: Draft

**Input**: Prepare summary input from an ingested RSS article using the body, RSS description, or original title, in that order.

## User Scenarios & Testing

### User Story 1 - Prepare input from the article body (Priority: P1)

As the project owner, I want the summary to draw from the article body when it is available so it can reflect the full source material already collected.

**Why this priority**: The body is the preferred source of detail for summarization.

**Independent Test**: Prepare an ingested article with a usable body and check that the result contains the original title, the cleaned body, and the original article link.

**Acceptance Scenarios**:

1. **Given** an ingested article with a usable body and no RSS description, **When** summary input is prepared, **Then** it includes the original title and cleaned body, identifies the body as the source material, and preserves the original publisher link.
2. **Given** an ingested article with both a usable body and a usable RSS description, **When** summary input is prepared, **Then** it uses the cleaned body and excludes the description from the source text.

---

### User Story 2 - Fall back to the RSS description (Priority: P2)

As the project owner, I want to use the RSS description when the article body is unavailable so a summary can reflect the information the publisher provided in the feed.

**Why this priority**: Some feeds provide a description without an article body.

**Independent Test**: Prepare an ingested article with a usable description and a body that becomes empty after cleaning. Verify that the result identifies the description as the only available source text beyond the title.

**Acceptance Scenarios**:

1. **Given** an ingested article with a missing body and a usable RSS description, **When** summary input is prepared, **Then** it includes the original title and cleaned RSS description, identifies the description as the source material, and preserves the original publisher link.
2. **Given** an ingested article with a body that becomes empty after cleaning and a usable RSS description, **When** summary input is prepared, **Then** it produces the same description-based result as when the body is missing.

---

### User Story 3 - Preserve a headline when only the title is available (Priority: P3)

As the project owner, I want an article with only a title to retain its headline and link so I can open the publisher's article without relying on invented details.

**Why this priority**: A title can identify an article even when there is too little source material for a detailed summary.

**Independent Test**: Prepare an ingested article with a title and original link and confirm that the title is copied verbatim to the TL;DR headline, with empty context and points.

**Acceptance Scenarios**:

1. **Given** an ingested article with an original title and link and with neither a body nor an RSS description, **When** summary input is prepared, **Then** the result uses the original title as the TL;DR headline, has an empty string for context and an empty list of points, preserves the original link, and contains no detailed summary or additional generated claims.
2. **Given** an ingested article whose body and RSS description are present but contain no usable text after cleaning, **When** summary input is prepared, **Then** it produces the same title-only result as when both fields are missing.

### Edge Cases

- Whitespace and markup alone do not count as usable text. Evaluate each field after cleaning.
- A short body or description still qualifies if it contains usable text. The rules use text availability rather than a word-count threshold.
- The title and link are required by ingestion before this function receives the article.

## Requirements

### Functional Requirements

- **FR-001**: The system MUST choose the first usable source available in this order: article body, RSS description, original title alone.
- **FR-002**: The system MUST clean the body and RSS description before deciding whether either provides usable text and preserve the meaning of the selected source material.
- **FR-003**: When the body is usable, the system MUST provide the original title and cleaned body for summarization and identify that the body was selected.
- **FR-004**: When the body is unavailable and the RSS description is usable, the system MUST provide the original title and cleaned RSS description for summarization and identify that the source material is limited to the description.
- **FR-005**: When neither text field is usable, the system MUST preserve the original title verbatim as the TL;DR headline, set context to an empty string and points to an empty list, and produce no detailed summary or additional claims.
- **FR-006**: The system MUST preserve the original publisher link in every outcome.

### Key Entities

- **Ingested RSS article** — An article with an original title and publisher link, plus a body and RSS description when available.
- **Prepared summary input** — The original title and link, the selected source type, and either the selected cleaned text for summarization or the title-only TL;DR.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Every documented acceptance scenario selects the expected source, including when both text fields are usable and when the body becomes empty after cleaning.
- **SC-002**: Every body-based or description-based acceptance scenario identifies the source used and contains the original title and cleaned text from that source.
- **SC-003**: Every title-only acceptance scenario preserves the original title verbatim and returns empty context and points, with zero additional generated claims and no detailed summary.
- **SC-004**: Every acceptance scenario preserves the original publisher link exactly.

## Assumptions

- This function starts with an already-ingested RSS article. Ingestion supplies the original title and publisher link.
- A field is usable when cleaning leaves readable source text. Preparation relies on the data already collected.
- Full-page fetching, summary quality review, and display are outside this specification.
