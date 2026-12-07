# Requirements Checklist: RSS Article Ingestion

- **Purpose** — Review the clarity, coverage, and consistency of the RSS ingestion requirements before drafting implementation tasks.
- **Created** — 2026-12-07
- **Feature** — [RSS Article Ingestion](../spec.md)
- **Review ownership** — The reviewer marks `[x]` after deciding that the written requirements satisfy the item. The marker records requirements approval only.

## Source Selection and Timing

- [x] CHK001 Are source eligibility and the treatment of disabled RSS sources, HTML sources, and unusable feed URLs defined consistently? [Consistency, Spec §FR-001, §FR-003, §SC-002]
- [x] CHK002 Does the wording define the first-20 window in feed order, including whether an invalid entry in that window makes room for a later entry? [Clarity, Spec §FR-001, §SC-005, Quickstart §Entry window]
- [x] CHK003 Do the documents use the same reference point for the five-minute delay when ingestion and the rest of the worker cycle end at different times? [Ambiguity, Spec §FR-006, §SC-006, Worker Contract §Entry point]
- [x] CHK004 Are the expected outcomes for an empty feed and a failed feed both defined? [Coverage, Spec §Edge Cases, §FR-003]

## Article Data and Identity

- [x] CHK005 Are a usable title and original URL defined clearly enough to distinguish accepted entries from skipped entries? [Clarity, Spec §FR-002, §Edge Cases, Data Model §Standardized article]
- [x] CHK006 Does the data model distinguish required fields, absent optional fields, and metadata supplied by the publisher? [Completeness, Spec §FR-002, Data Model §Standardized article]
- [x] CHK007 Do the requirements state that identity is scoped to one source, that GUID takes precedence, and that the original URL is used when the GUID is missing? [Consistency, Spec §FR-004, §SC-003, Data Model §Standardized article]
- [x] CHK008 Is the outcome for a repeated identifier with edited content clear, and is it distinct from the outcome when an entry gains or loses its GUID between runs? [Edge Case, Spec §FR-004, Data Model §Standardized article]
- [x] CHK009 Is the expected treatment of an identical article URL from two independently configured sources consistent across the spec and design? [Consistency, Spec §FR-004, Data Model §Standardized article]

## Failure Handling and Security

- [x] CHK010 Do the documents distinguish a skipped entry, a duplicate, and a source failure, with enough detail for a reviewer to tell which outcomes count as successfully stored? [Measurability, Spec §FR-003, §SC-002, Data Model §Fetch log]
- [x] CHK011 Do the requirements define what makes source failures visible when the usual fetch log is unavailable? [Recovery, Spec §FR-003, Constitution §III, Data Model §Fetch log]
- [x] CHK012 Are the rules for retaining meaningful publisher content, cleaning untrusted input, and omitting sensitive data from diagnostics consistent across the design? [Security, Spec §FR-002, Constitution §I–II, Plan §Constitution Check]

## AI Independence and Data Migration

- [x] CHK013 Is the no-AI scenario measurable from worker startup through availability of stored articles without AI credentials? [Acceptance Criteria, Spec §FR-005, §SC-004, Worker Contract §AI mode]
- [x] CHK014 Do the documents define which existing AI-enabled behavior is preserved and set clear boundaries around deferred extraction, summarization, and UI work? [Coverage, Spec §Assumptions, Worker Contract §AI mode]
- [x] CHK015 Does the migration design state which existing IDs, publisher data, and related records must survive an upgrade? [Completeness, Data Model §Migration]
- [x] CHK016 Does the migration design specify when to stop and what state must be preserved if legacy records cannot be mapped safely? [Recovery, Gap, Data Model §Migration]
- [x] CHK017 Do the success criteria cover source selection, normalization, repeat handling, AI-off operation, the entry limit, and scheduling with observable outcomes? [Measurability, Spec §SC-001–SC-006, Quickstart]

## Notes

- Keep findings next to the relevant item. Leave the item unchecked while it needs clarification or review.
- `$speckit-implement` reads the review markers as a gate and leaves them for the reviewer to manage.
- The [built-in requirements checklist](requirements.md) has its own lifecycle under `$speckit-specify` and `$speckit-clarify`.
