<!--
Sync Impact Report
Version change: 1.1.0 → 1.2.0 (requires a dedicated branch per function)
Principles modified: none
Sections updated: Development and Review
Sections removed: none
Follow-up: TODO(RATIFICATION_DATE) records the pending adoption date.
-->

# Tech Blog Constitution

## Core Principles

### I. Confidentiality

Access to sensitive data MUST be limited to what each operation requires. Credentials, personal
data, and private production data MUST stay out of version control.

### II. Integrity

Article processing MUST preserve publisher attribution, the original article link, and the factual
meaning of the source. The system MUST distinguish missing source data from publisher-provided
values. External input MUST be treated as untrusted and cleaned or sanitized before persistence
or AI processing. Ingestion MUST be idempotent when it reprocesses the same source entries.

### III. Availability and Resilience

A failure in one source MUST be visible and MUST allow processing of independent sources to
continue.

### IV. Summary Quality Before Display

Each AI-generated TL;DR and detailed summary MUST meet the agreed criteria for factual accuracy,
coverage of key points, and clarity before it is displayed.

### V. One Function at a Time

Each specification MUST cover one system function with an independently verifiable outcome.
Define acceptance scenarios and verify the function against them before marking it complete.

## Scope Boundaries

The [Project Brief](../../document/project-brief.md) defines the project scope and phase sequence.
Split each phase into functions that can be specified and verified independently. Maintaining the
source inventory, fetching articles, and normalizing articles are examples of separate functions.
Define the initial source list, standardized article schema, and summary approval threshold in the
relevant specification or plan.

## Development and Review

Use [AGENTS.md](../../AGENTS.md) for coding style, the testing workflow, and commit checks.
Spec Kit uses its feature template for each function. Specifications, plans, and implementation
reviews MUST check the applicable principles. Record verification results for the function under
review.

Each implementation MUST start on a new Git branch dedicated to that function. A branch created
during specification is suitable if it is dedicated to the same function. Keep the function's
implementation and related test changes on that branch.

## Governance

The project owner approves amendments. Document the rationale, the principles affected, and any
required updates to existing specs or plans. Use a major version change for incompatible governance
changes or removals, a minor change for new or materially expanded principles, and a patch for
clarifications that preserve intent.

**Version**: 1.2.0 | **Ratified**: TODO(RATIFICATION_DATE): Record the adoption date when confirmed. | **Last Amended**: 2026-12-04
