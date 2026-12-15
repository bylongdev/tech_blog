# Feature Specification: Validate Summary and TL;DR Schema

**Feature Branch**: `codex/006-validate-summary-schema`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "Rework 006 to check the schema of 004 output only. Defer quality and content evaluation."

## Clarifications

### Session 2026-12-16

- Q: What happens to existing AI assessment work at cutover? → A: Pause and retain queued work without automatic resumption. Preserve prior results and stop new assessments.
- Q: Which schema results remain available after restart? → A: Retain the latest result for each pair version, including superseded versions.
- Q: When may downstream worker steps use the pair? → A: Only when the current version is VALID. Independent work continues.
- Q: How should interrupted schema checks recover? → A: Resume unfinished checks and retry transient failures at most twice across restarts. Exhaustion requires an explicit rerun.
- Q: How many registration retries are allowed? → A: Two across restarts, counted separately from validation. Exhaustion requires an explicit rerun.
- Q: What if a pair returns after replacement? → A: Reuse VALID or INVALID under unchanged rules. Recheck superseded work or changed rules. Keep ERROR manual.
- Q: How are operator commands verified? → A: One automated check manages the test worker and exercises both commands.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Check a generated pair (Priority: P1)

As a pipeline operator, I want to know whether a saved Summary and TL;DR follow the agreed structure before another step consumes them.

**Independent Test** — Check synthetic pairs with known shapes without any source article, model or editorial labels.

**Acceptance Scenarios**

1. **Given** nonblank Summary and headline, empty context and zero points, **When** checked, **Then** return VALID even when Summary equals the headline.
2. **Given** a pair with three complete points, **When** checked, **Then** return VALID. Adding a fourth point yields INVALID at tldr.points.
3. **Given** a missing headline, a blank Summary or a numeric detail in the second point, **When** checked individually, **Then** return INVALID naming tldr.headline, summary or tldr.points[1].detail respectively.
4. **Given** structurally valid text, **When** its claims, language, relevance or metadata change without changing the pair's structure or required nonblank values, **Then** the result stays VALID.

### User Story 2 - Diagnose failures safely (Priority: P2)

As an operator, I want to distinguish malformed output from absent generation and processing failures so I can investigate the right step.

**Independent Test** — Process a mixed batch twice, including an unavailable record and a replacement pair.

**Acceptance Scenarios**

1. **Given** a skipped or failed generation, **When** requested explicitly, **Then** report SKIPPED. A successful generation missing either required value is INVALID.
2. **Given** a record that remains unreadable after allowed retries, **When** checked, **Then** report ERROR and continue with independent pairs.
3. **Given** a malformed pair later replaced by a valid pair, **When** checked again, **Then** only the replacement result applies. Repeating the check leaves the article and its approval unchanged.
4. **Given** a previously VALID pair replaced by an unchecked pair, **When** a dependent step starts, **Then** it waits for VALID on the replacement while unrelated work continues.

5. **Given** two transient read failures separated by a restart, **When** the third attempt succeeds, **Then** use its schema decision. If it fails again, report ERROR without a fourth automatic attempt.

### Edge Cases

- Reject nulls, wrong types, missing or unexpected TL;DR and point fields, blank required text and non-list points. Never coerce or repair values.
- Context must exist and may be empty or whitespace. Preserve point order. Identical labels or claims do not affect structure.
- Treat instructions in text as ordinary data. Report paths and rule violations without copying submitted values.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** — In the worker, automatically check each newly saved successful [004](../004-generate-article-summary/spec.md) pair. Check historical pairs only on explicit individual request. Limit the input to generation eligibility, identity, Summary and TL;DR.
- **FR-002** — Apply the same pair rules as 004. Summary must be nonblank text. TL;DR must contain exactly headline, context and points. Headline must be nonblank text and context must be text.
- **FR-003** — Points must be an ordered list of zero to three entries. Each entry contains exactly label and detail, both nonblank text. Nonblank means at least one non-whitespace character.
- **FR-004** — Return VALID only when every structural rule passes. For INVALID, identify at least one offending field using zero-based point positions and a specific reason such as missing, unexpected, wrong type, blank or too many entries.
- **FR-005** — Distinguish SKIPPED for known non-generation from ERROR for operational failure. Give a safe reason for each and continue independent work. Neither counts as a schema decision. Resume unfinished schema checks after restart. Registration and validation each allow one initial attempt and at most two retries for transient failures per run across restarts. Report ERROR immediately for permanent failures or after exhaustion and wait for an explicit rerun. Never retry INVALID automatically.
- **FR-006** — Retain one latest result per identified candidate and pair version across restarts. Rechecks update that result without duplicates. Repeated checks of unchanged data under the same rules must agree. Never present a superseded result as current. When A returns after B, reuse VALID or INVALID only for identical A and unchanged rules. Recheck a superseded A or changed rules. ERROR takes precedence and requires an explicit rerun.
- **FR-007** — Make zero AI calls for this check. Do not score, compare with source content, regenerate, repair, or change generation status, attribution, links, [005 approval](../005-article-visibility/spec.md) or visibility. Structural validity alone cannot authorize display.
- **FR-008** — At cutover stop creating or starting AI quality assessments. Preserve previous results and pause outstanding work without cancellation or automatic resumption, including after restart.
- **FR-009** — Downstream worker steps requiring Summary or TL;DR may consume only the current version with a VALID result. Missing results, INVALID, ERROR and SKIPPED block that use. Independent processing and 005 visibility remain unchanged.

### Key Entities

- **Generated pair** — One saved Summary and TL;DR for a specific candidate and version.
- **Schema result** — Pair identity, outcome and safe diagnostic information when applicable.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** — All valid examples with zero, one, two and three points pass. All single-rule violations in FR-002 and FR-003 fail with a correct field and reason.
- **SC-002** — Completed schema decisions agree across two runs for the same readable pair and rules. After replacement and restart, both versions remain retrievable with one result each. Zero superseded results appear current. Verify A → B → A with both reused and rechecked outcomes.
- **SC-003** — In a mixed batch, all skipped and unavailable cases are distinguished correctly and every independent readable generated pair receives a decision. Verify each stage independently stops after three failed attempts across restarts. One unattended test must exercise both operator commands and shut down its test worker.
- **SC-004** — Across all scenarios, zero AI requests, content changes, publication changes or diagnostic disclosures of article text occur.

## Assumptions

- 004 owns the full generation response, metadata, normalization and generation retries. This revision checks only the saved pair. No metadata validation, source verification, editorial benchmark, human review workflow or interface changes are included.
- This specification supersedes the [previous quality assessment design](archive/quality/spec.md). Its implementation and verification records describe earlier behavior. They do not certify this revision. After a worker restart, verify that existing quality work remains paused and no new quality requests appear.
