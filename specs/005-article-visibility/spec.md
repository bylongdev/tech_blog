# Feature Specification: Article Visibility

**Feature Branch** (target): `codex/005-article-visibility`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "Readers can see only verified articles. Administrators can see all articles. Articles are unverified by default."

## Clarifications

### Session 2026-12-14

- Q: Which articles can administrators inspect? → A: All article candidates (ArticleCandidate), regardless of status. RSS entries without a candidate are excluded.
- Q: Where should administrators see verification status? → A: Show Verified or Unverified in both the management list and candidate details, without filters or approval controls.
- Q: When must readers stop receiving an unverified article? → A: Check each list request. An open page does not automatically remove previously loaded cards.
- Q: How should the two applications interpret verification? → A: Share one definition for the management list and details.
- Q: Where should repeatable verification checks live? → A: Keep them local to the developer machine and outside version control.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Browse verified articles (Priority: P1)

As a reader, I want to see only articles whose current content has been approved for publication.

**Why this priority**: Unverified titles, summaries and links can reach readers even when the full article is hidden.

**Independent Test**: Browse as a guest and as a signed-in reader with a mix of verified and unverified articles.

**Acceptance Scenarios**:

1. **Given** only unverified articles, including older articles, **When** a reader opens the homepage or article list, **Then** it contains no articles.
2. **Given** 11 verified articles interleaved with 89 unverified articles, **When** a reader browses pages of ten, **Then** the pages contain ten and one distinct verified articles and any displayed total is 11.
3. **Given** an unverified article, **When** a reader follows a direct link or changes filters, **Then** no article fields are revealed and direct access is indistinguishable from an unknown article.

### User Story 2 - Inspect all article candidates as an administrator (Priority: P2)

As an administrator, I want to inspect every article candidate so I can investigate unpublished content and processing failures.

**Why this priority**: Administrators need access to articles that readers cannot see.

**Independent Test**: Compare the same collection in the administrator and reader views.

**Acceptance Scenarios**:

1. **Given** verified and unverified candidates, including queued, rejected and failed candidates, plus an RSS entry without a candidate, **When** an authenticated administrator browses the management list and opens each candidate, **Then** every candidate is accessible, verification remains unchanged and the standalone RSS entry is absent.
2. **Given** a guest or regular account, **When** they request the management list or an individual management record, **Then** access is denied.
3. **Given** an administrator using the public view, **When** they browse, **Then** they see the same verified articles as readers.
4. **Given** two successfully processed candidates with only one approved, **When** an administrator compares their list entries and detail views, **Then** both views label the approved candidate Verified and the other Unverified.

### User Story 3 - Keep verification tied to the current content (Priority: P1)

As a reader, I want changes to a verified article to require fresh approval before publication.

**Why this priority**: Earlier approval cannot establish that replacement content is safe to display.

**Independent Test**: Start with verified articles and compare reader visibility after each processing outcome.

**Acceptance Scenarios**:

1. **Given** a new article, **When** body validation and summary generation succeed, **Then** it remains unverified and hidden until explicitly approved.
2. **Given** a verified article, **When** its content is replaced, its body is rejected, evidence is insufficient to summarize, or format retries are exhausted, **Then** verification ends with that change and readers never see the changed version under the old approval.
3. **Given** a verified article, **When** a duplicate is skipped or a stale update is discarded, **Then** the current content and verification remain unchanged.
4. **Given** a hidden article, **When** its current version receives explicit approval through a separate process, **Then** it becomes eligible for reader display.

### Edge Cases

- Missing verification history leaves an article hidden, even if it already has a summary.
- If verification cannot be established, no article content may be disclosed to readers.
- A page beyond the last verified article returns no articles, even if unverified articles remain.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: All public views must exclude entire unverified articles, including identifiers, titles, links, publisher details, summaries and full text. Only verified articles count toward page sizes and totals.
- **FR-002**: New articles and historical articles without explicit approval must default to unverified. Successful processing and administrative inspection must never grant verification.
- **FR-003**: Public requests for hidden articles must reveal no more than requests for unknown articles. Filters and account roles must not bypass public visibility rules.
- **FR-004**: Only authenticated administrators may use management views. They must be able to list and inspect all article candidates regardless of processing or verification status. RSS entries without a candidate are excluded from both the management list and individual article views.
- **FR-005**: Verification must apply only to the approved version. Replacement, body rejection, insufficient evidence and terminal format failure must invalidate approval immediately. Skipped or discarded updates must preserve the current version’s approval.

- **FR-006**: The management list and detail view must each show a read-only verification label for every candidate. Show Verified only for explicit approval of the current version and Unverified otherwise. Keep this label distinct from processing status.

### Key Entities

- **Article candidate** — An article admitted to processing, including its source content and any available summary and TL;DR. An RSS entry alone does not qualify.
- **Verification** — Explicit approval of the current article for reader display. Missing approval means unverified.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Zero unverified article fields appear in any public view. The 100-article scenario yields exactly 11 unique verified articles across two pages of ten and one.
- **SC-002**: Hidden and unknown links give readers the same result. Guests and ordinary accounts can inspect zero management records.
- **SC-003**: Administrators can find and open all 100 candidates in the same collection, including rejected and failed candidates, without changing which 11 are publicly visible. Adding a standalone RSS entry leaves the management count at 100 and that entry unavailable for individual inspection.
- **SC-004**: Every public list request started after an invalidating change commits must exclude the affected article, including requests for additional pages. Previously loaded cards need no automatic removal. Refreshing the list must discard them. All skipped and discarded updates preserve visibility.

- **SC-005**: For the 100 candidates in SC-003, both management views show exactly 11 Verified and 89 Unverified labels across the collection, with zero disagreements for individual candidates.

## Assumptions

- Verified means approved for publication. [003](../003-prepare-summary-input/spec.md) checks body eligibility and [004](../004-generate-article-summary/spec.md) generates content. Neither step grants approval. This feature never initiates reprocessing of approved articles.
- This feature covers article visibility and read-only verification labels for administrators. Verification filters, quality assessment, approval controls, granting approval and new public detail pages are outside scope.
- All public views must enforce these rules before generated articles reach readers. Until approvals exist, the public list stays empty.
