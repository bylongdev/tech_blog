# Feature Specification: Prepare Summary Input from Required Body

**Feature Branch**: `codex/003-prepare-summary-input`, based on ingestion checkpoint `20f33e7`.

**Created**: 2026-12-07

**Revised**: 2026-12-09 — body is mandatory; description/title substitution is removed. Implementation and targeted verification are complete; see [evidence](verification.md).

**Status**: Implemented and verified within the scope recorded in [verification.md](verification.md).

**Input**: Prepare summary input only from an already-ingested article with a usable, verified publisher body. Reject invalid downstream input visibly without calling AI.

## Clarifications

### Session 2026-12-08

- Q: What happens when the article body is missing or contains only a supported navigation prompt? → A: Drop the incoming entry before RawArticle storage and log the reason under feature 001. Do not substitute description or title. If such data reaches feature 003 through historical rows or a bypass, reject downstream processing, log it, and make no AI call. This body-required instruction supersedes the earlier description/title fallback decision.

## User Scenarios & Testing

### User Story 1 - Prepare verified body input (Priority: P1)

As the project owner, I want summarization to receive the original title/link and the genuine publisher body so that metadata cannot silently become article evidence.

**Independent Test**: Use a body-qualified article produced by the revised ingestion contract; check the prepared source, body origin, text, title, and original link without invoking a model.

**Acceptance Scenarios**:

1. **Given** an article with a verified publisher body and valid title/link, **When** input is prepared, **Then** it contains the original title/link, the normalized body text, and identifies the source as body with its verified origin.
2. **Given** a valid body and a different RSS description, **When** input is prepared, **Then** only the body is supplied as article evidence; description, snippet, and title-only content are never substituted.
3. **Given** a short substantive body or body containing article facts alongside a supported navigation prompt, **When** input is prepared, **Then** it remains eligible without a word-count threshold and without losing source meaning.

### User Story 2 - Reject unusable or unverified body (Priority: P2)

As the project owner, I want missing or unverifiable source content to be rejected visibly so an AI result cannot conceal the input failure.

**Independent Test**: Supply missing, empty, navigation-only, and unverified-body fixtures; confirm an explicit rejection, no prepared model input, no generated summary/TL;DR, and no model invocation.

**Acceptance Scenarios**:

1. **Given** body is missing but title/description are present, **When** preparation runs, **Then** it rejects with a missing-body reason and does not create a title-only or description-based result.
2. **Given** the normalized body is blank or consists only of supported navigation prompts, **When** preparation runs, **Then** it rejects with the corresponding reason. Upstream markup-only bodies are already rejected during ingestion cleaning.
3. **Given** stored text has no verified publisher-body origin, including historical content that may have come from description/snippet, **When** preparation runs, **Then** it rejects as unverified even if the text is nonempty. Do not infer provenance from the text.

### User Story 3 - Record rejection and continue independent work (Priority: P3)

As the project owner, I want rejected deliveries to remain visible and not loop through AI retries, while valid independent articles continue processing.

**Independent Test**: Deliver one invalid stored article, a repeat of that delivery, and a valid independent article. Inspect terminal rejection, safe logs, zero rejected-article model calls, and valid-article completion.

**Acceptance Scenarios**:

1. **Given** an eligible candidate fails the body gate, **When** the consumer handles it, **Then** it records a terminal rejected outcome and reason, logs safe candidate/source context, produces no generated summary/TL;DR, and never marks it extracted.
2. **Given** a rejected candidate is delivered again or a recovery cycle runs, **When** work is reconciled, **Then** it is not submitted to AI again and is not automatically requeued. Existing raw data is retained for audit, without deletion or guessed repair.
3. **Given** rejection persistence, source retrieval, model invocation, or successful-output persistence fails, **When** processing runs, **Then** the operational failure remains visible and is not reported as a successful rejection/extraction. Failure of one article does not prevent another valid article from completing.

### Edge Cases

- The upstream [required-body ingestion contract](../001-rss-ingestion/spec.md) accepts verified publisher article-content fields, not description/summary/snippet aliases. Body origin proves the field source, not that the entire original web page was supplied.
- Body cleaning happens once at ingestion. Preparation validates stored normalized text; it must not decode entities or strip markup again in a way that changes literal code or publisher meaning.
- Supported navigation prompts are the closed set "Read more", "Continue reading", "Read full article", and "Read the full article". Matching is case-insensitive after whitespace normalization. A whole field containing one or more complete supported phrases surrounded/separated only by whitespace or `. , ; : ! ? … › » →` is navigation-only. Short substantive/mixed text and other nonempty text outside the bounded matching policy remain eligible if provenance is verified.
- Ingestion drops invalid incoming entries before RawArticle, candidate, image discovery, or AI handoff. Feature 003 does not delete historical articles; it drops their invalid downstream processing and records terminal rejection.
- Unexpected invalid required title/link or malformed field types fail explicitly. Infrastructure errors must not be converted into body rejections.
- Notifications mean the existing operational logs and durable rejection reason. No email, messaging, or new user interface is requested.

## Requirements

### Functional Requirements

- **FR-001**: The system MUST prepare input only from a usable, verified publisher body, preserving the original title/link and normalized body meaning and identifying the body origin.
- **FR-002**: The system MUST validate the upstream body/provenance invariant before model invocation, using the same normalized-body usability rules as ingestion. It MUST NOT re-clean normalized text destructively.
- **FR-003**: The system MUST reject missing, blank, supported navigation-only, or unverified body with a distinguishable reason and zero model invocations. Description, summary, snippet, title, embedding text, and fetched original pages MUST NOT replace missing body.
- **FR-004**: Rejection MUST create no generated summary/TL;DR and MUST NOT be marked extracted. If a candidate has partial generated summary/TL;DR from an earlier failed attempt, rejection MUST clear those generated fields while retaining raw publisher data.
- **FR-005**: The system MUST persist a terminal rejection reason and time before treating an invalid delivery as handled. Repeated rejected delivery and automatic recovery MUST NOT invoke AI or requeue it again. Operational errors MUST remain failures rather than successful domain outcomes.
- **FR-006**: The system MUST log safe candidate/article/source identifiers and rejection codes, with no publisher text, complete prompts, model responses, credentials, or sensitive URLs. A rejection-state write failure MUST remain observable through operator logs.
- **FR-007**: The system MUST continue independent valid work after an article rejection/failure and preserve existing delivery identity, article identity, and raw data. No historical deletion or inferred body-origin repair is permitted.
- **FR-008**: Initial, recovered, and legacy queue deliveries MUST resolve the committed article through its candidate and apply the same body gate; a queued content snapshot MUST NOT establish body or provenance.

### Key Entities

- **Body-qualified article** — An ingested article with original title/link, normalized publisher body, and a verified publisher-body origin under feature 001.
- **Prepared summary input** — A successful body-only result containing original title/link, normalized source text, and verified body origin.
- **Rejected summary input** — A domain result with a safe body rejection reason and no selected text or generated output.
- **Candidate rejection** — The durable terminal processing outcome, reason, and time for an invalid candidate; distinct from a transient operational failure.

## Success Criteria

### Measurable Outcomes

- **SC-001**: All three US1 scenarios preserve original title/link and normalized body exactly and supply no substituted description/snippet evidence.
- **SC-002**: Every missing/blank/navigation-only/unverified-body fixture yields its expected rejection and zero AI invocations, including all four supported navigation phrases and matching variants.
- **SC-003**: Rejected candidates have a durable terminal outcome, reason, and time; summary/TL;DR are absent, repeat delivery/recovery causes zero AI calls, and no raw row is deleted or relabeled.
- **SC-004**: Failure-injection checks preserve visible operational failure, safe diagnostic output, and independent valid-article completion. Initial/recovered/legacy payloads all use committed body provenance.

## Assumptions

- Feature 001's required-body revision is implemented and verified at checkpoint `20f33e7`; see its [verification evidence](../001-rss-ingestion/verification.md). Its migration must precede 003's migration when deploying. Historical completion checks from the old optional-body ingestion do not meet this prerequisite.
- Existing records without verified origin are unverified; content presence alone is insufficient. Their repair/re-ingestion is separate work.
- Full-page fetching, AI summary quality approval/display, source inventory, image processing, and broad architecture refactoring are outside this specification.
