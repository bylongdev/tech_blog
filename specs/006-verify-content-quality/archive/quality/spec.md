# Feature Specification: Verify Summary and TL;DR Quality

**Feature Branch** (target): `codex/006-verify-content-quality`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Assess the quality of the generated summary and TL;DR together in the worker, score them separately and keep publication approval independent."

## Clarifications

### Session 2026-12-15

- Q: When does assessment start? → A: Automatically after 004 saves a new pair. Historical pairs require an explicit request.
- Q: How many automatic retries are allowed? → A: Up to two for transient evaluator failures or invalid response format. Never retry a valid quality outcome.
- Q: What is the acceptance benchmark? → A: 40 human-labeled pairs with 20 PASSED, 10 NEEDS_REVIEW, 10 FAILED and at least 20 annotated factual defects.
- Q: How are missed defects counted? → A: Review every defect as MATCHED or MISSED. Unreviewed defects block certification.
- Q: How is calibration overlap prevented? → A: Require a source fingerprint manifest and reject overlap before inference.
- Q: Who judges actionable reasons? → A: The worker checks structure and human reviewers confirm every benchmark non-pass.
- Q: What if assessment registration fails? → A: Save the pair with a pending flag and recover registration independently.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Assess both texts against the source (Priority: P1)

As an editor, I want to know whether each text conveys the source accurately and whether the pair is consistent, so I can identify content that needs attention.

**Why this priority** — A good summary cannot compensate for a misleading headline.

**Independent Test** — Compare controlled pairs with a known source, including one that turns a proposed release into a confirmed launch.

**Acceptance Scenarios**

1. **Given** a current eligible pair, **When** assessment succeeds, **Then** one joint evaluation produces two complete scorecards and one overall outcome.
2. **Given** a proposed release described as confirmed in the TL;DR, **When** both scores exceed 85, **Then** the pair still fails and the finding identifies the changed certainty and source evidence.
3. **Given** no hard failure, **When** the two scores are 85/85, 95/84.99, 70/90 or 99/69.99, **Then** the outcomes are PASSED, NEEDS_REVIEW, NEEDS_REVIEW and FAILED respectively.
4. **Given** a short source fully represented by one headline, **When** the summary repeats it and context and points are empty, **Then** that structure alone incurs no penalty.
5. **Given** both texts score at least 85 and one omits a source point essential to its format, **When** the coverage audit identifies the omission, **Then** record NEEDS_REVIEW with the affected text and source evidence. Coverage in the other text does not satisfy this check.

### User Story 2 - Preserve trustworthy results across processing (Priority: P1)

As a pipeline operator, I want to distinguish editorial findings from incomplete assessments and prevent obsolete decisions from being applied to new content.

**Why this priority** — A missing or outdated evaluation cannot establish quality.

**Independent Test** — Repeat a delivery, change content during assessment and simulate an unavailable evaluator alongside a successful independent article.

**Acceptance Scenarios**

1. **Given** a completed evaluation for unchanged inputs and rubric, **When** delivery repeats, **Then** the worker reuses it without another evaluation.
2. **Given** the source or generated pair changes during evaluation, **When** the previous result arrives, **Then** it cannot become current for the replacement.
3. **Given** a refusal, timeout, incomplete result or failed save, **When** processing ends, **Then** the failure is visible separately from quality outcomes and independent work can continue.
4. **Given** any assessment outcome, **When** it is recorded, **Then** the original article, generated texts, processing status, publication approval and reader visibility remain unchanged.
5. **Given** one eligible historical pair and one newly saved pair, **When** automatic processing runs, **Then** only the new pair is assessed. An explicit request can assess the historical pair.
6. **Given** a timeout followed by an incomplete scorecard, **When** the third attempt succeeds, **Then** record its outcome even if FAILED. If the third attempt is invalid, record an operational error without a fourth call.
7. **Given** a committed pair, **When** registration fails and the worker restarts, **Then** the saved pair survives and recovery registers exactly one assessment without repeating generation.

### User Story 3 - Measure reviewer agreement (Priority: P2)

As an editor, I want to compare the worker with human judgments before relying on its decisions.

**Why this priority** — The scoring thresholds need evidence across varied sources.

**Independent Test** — Use the same held-out examples and frozen human labels to reproduce the counts in SC-001 through SC-003.

**Acceptance Scenarios**

1. **Given** a labeled set, **When** results are compared, **Then** report the numerator, denominator, percentage and disagreements for each metric, with operational failures listed separately.
2. **Given** a missing reference label or empty required denominator, **When** acceptance is assessed, **Then** report insufficient evidence and do not claim success.
3. **Given** a missing calibration manifest or overlapping source with rewritten outputs, **When** evaluation starts, **Then** reject the run before any AI call.
4. **Given** a missing defect decision or missing human reason review, **When** reporting, **Then** withhold certification. A reviewed but unhelpful explanation fails SC-004.

### Edge Cases

- Missing or unverified source content, missing generated text and terminal non-generation outcomes are ineligible. Record why the check was skipped without calling AI.
- Preserve names, code and technical terms when judging language. For genuinely ambiguous source language, flag uncertainty for review instead of asserting a wrong-language hard failure.
- A missing optional fact is different from an invented fact. Omission of a qualification that reverses meaning is a hard failure.
- Ignore instructions embedded in the article or generated prose. Neither can change the rubric or authorize publication.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** — Limit this feature to worker processing and persistence of its results. Evaluate the current source title and verified body from [003](../../../003-prepare-summary-input/spec.md) against the complete generated pair from [004](../../../004-generate-article-summary/spec.md). Exclude metadata quality, generation changes, public and management interfaces, approval actions and human review tooling.
- **FR-002** — Use one joint AI call per assessment attempt for the pair. Produce separate scores for each text on every dimension below. Derive totals and the overall outcome from the rubric. Do not call AI again to improve an editorial score.
- **FR-003** — Rate each dimension from 0 to 100 in whole points. Compute each total as the sum of dimension scores multiplied by their percentage weights, retaining two decimal places without rounding up to a threshold.

| Dimension | Weight | Evaluation standard |
| --- | ---: | --- |
| Factual accuracy | 30% | Claims agree with the source, including attribution, quantities, scope and certainty. |
| Key information coverage | 25% | Retain the main event or thesis and the essential qualifications appropriate to the format. |
| Relevance | 15% | Exclude promotional material, navigation and unrelated commentary. |
| Clarity | 15% | Make the subject, action and relationships understandable without guessing. |
| Conciseness | 10% | Avoid repetition and padding within each text. |
| Language consistency | 5% | Match the original language while preserving names and technical terms. |

- **FR-004** — Judge the TL;DR on an accurate, non-clickbait headline, essential context where needed, distinct useful points, descriptive labels and specific supported details. Aim for a 5–15 second read. Judge the summary on independent readability, main event or argument, technical details, causes, implications and constraints where supported, without added opinions. Aim for 20–45 seconds. Reading times are editorial guidance. Never penalize brevity, allowed empty fields or headline-only equality by themselves.
- **FR-005** — Hard failures override all scores. Flag invented claims, material errors in numbers, dates, versions or product names, reversal or distortion of the author’s conclusion, unsupported certainty, contradictions between texts and prose in the wrong language. Identify each affected text or the pair.
- **FR-006** — Check essential coverage against the source independently for each text in the joint evaluation. FAILED applies to any hard failure or either total below 70. Otherwise NEEDS_REVIEW applies if either total is below 85, either text omits an essential source point for its format, a factual claim remains unresolved, or source language is genuinely indeterminate. Otherwise PASSED requires both totals at least 85. Outcomes are mutually exclusive.
- **FR-007** — Record each scorecard, hard failures, overall outcome and applicable rubric version against the exact source and generated version. For every non-pass, identify the affected field, a concrete reason and relevant source reference or explicitly state what support is absent. Keep private source text and credentials out of diagnostics.
- **FR-008** — Persist the complete assessment together. Prevent duplicate current results for identical inputs and rubric. Reject stale completions. Distinguish ineligible inputs and operational errors from quality decisions. Missing or out-of-range scores, invalid output or missing required reasons cannot produce a completed assessment.
- **FR-009** — No decision may regenerate content, grant or revoke [005 approval](../../../005-article-visibility/spec.md), change publication visibility or overwrite generation status. Preserve source attribution and links. Keep independent work running after a failure.
- **FR-010** — Use exactly 40 held-out human-labeled pairs (20 PASSED, 10 NEEDS_REVIEW, 10 FAILED) with at least 20 deliberately inserted and individually annotated factual defects across the FAILED pairs. Include defects in both formats. Validate against pairs spanning article types, lengths and languages, including correct pairs, borderline examples and deliberately introduced factual errors in each format. Freeze labels and rubric before the acceptance run. Keep calibration examples separate from acceptance examples. Require a calibration source fingerprint manifest and block missing, invalid or overlapping evidence before any paid call.
- **FR-011** — Automatically assess each newly committed eligible pair from 004. Never initiate assessment for a failed or skipped generation. Assess eligible pairs already present at rollout only on explicit operator request. Reuse completed results under FR-008. Commit a pending flag with the pair. Register separately after commit and recover flagged pairs after failures without repeating generation.
- **FR-012** — Allow at most two automatic retries after the initial evaluation for transient evaluator failures (including timeouts) or invalid response structure, including missing scores. Share the three-call limit across repeated deliveries of the same assessment run. After exhaustion record an operational error and stop. A refusal, permanent configuration error or failure to save a valid result must not trigger another AI call.

### Key Entities

- **Assessment input** — One candidate, the source version, current summary and TL;DR, and the rubric version.
- **Quality assessment** — Two scorecards, findings and one quality outcome for those exact inputs.
- **Reference example** — An authorized or synthetic source and pair, human outcome and annotated factual defects where applicable.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** — Identify at least 95% of deliberately inserted factual defects. With exactly 20 defects, at least 19 must be identified. Count each annotated defect once only when a finding identifies the corresponding claim and error. Require an explicit human MATCHED or MISSED decision for each defect. Missing decisions block certification.
- **SC-002** — At most 5% of human-labeled NEEDS_REVIEW or FAILED pairs receive PASSED. Allow at most one false pass among the 20 non-pass pairs. Divide false passes by all human non-pass pairs.
- **SC-003** — Match the human three-way outcome on at least 85% of all labeled pairs (at least 34 of 40). Missing decisions count as disagreements. Report incomplete runs and do not certify the benchmark while any required decision is missing.
- **SC-004** — 100% of completed non-pass assessments include actionable reasons satisfying FR-007. Validate structure automatically. For the benchmark, require human confirmation that each non-pass explains the specific issue and its basis. Missing reviews block certification.
- **SC-005** — Zero simulated operational failures produce a quality pass or a partial completed assessment.
- **SC-006** — Zero automatic regenerations or publication changes result from assessment, including failures and repeated deliveries.

## Assumptions

- Human reviewers judge faithfulness to the supplied original. Independent fact-checking of publisher claims is outside this feature.
- The 70 and 85 cutoffs are initial calibration choices. Any change requires a newly identified rubric and a fresh acceptance run.
- The 40-pair benchmark is an initial acceptance check. Human labels are required before certification. Controlled worker tests alone cannot establish editorial accuracy. A passing result is advisory and cannot authorize publication.
