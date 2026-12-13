# Feature Specification: Article visibility

**Status**: Draft · **Target branch**: codex/005-article-visibility

## User Scenarios & Testing

### US1 — Read approved articles only (P1)

As a reader I should see only explicitly approved articles. This protection must be active before [004](../004-generate-article-summary/spec.md) results reach readers.

**Independent test** — Seed mixed approval states and exercise the public list and direct requests per [quickstart](quickstart.md).

1. Given no approvals, when browsing, readers see an empty list.
2. Given mixed approvals, when paging, only approved articles appear and hidden records consume no slots.
3. Given an unapproved ID, direct reader requests cannot retrieve any article fields. Existing admin inspection stays restricted.

## Requirements

- **FR-001**: Hide entire unapproved articles including historical records, titles and links. Apply [reader visibility](contracts/reader-visibility.md) before pagination.
- **FR-002**: Generation never grants approval. Preserve existing administrator inspection. Quality assessment and granting approval remain separate work.

## Key entities

ArticleCandidate carries explicit approval of the current content. Add nullable approvedAt (timestamp with millisecond precision), default SQL NULL without backfill, in a separate forward migration. Clear it atomically on replacement, body rejection, insufficient evidence or format exhaustion. Preserve it on skipped or losing writes.

## Success Criteria

- **SC-001**: Zero hidden records leak through public responses. Eleven eligible approved records fill pages of ten and one without duplication.
- **SC-002**: Hidden and unknown direct IDs are equally unavailable. Ordinary accounts cannot use administrative routes.

## Assumptions

No public detail endpoint or approval workflow is added. Keep reader traffic isolated until all API instances enforce filtering.
