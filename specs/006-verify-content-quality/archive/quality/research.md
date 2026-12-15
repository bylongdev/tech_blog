# 006 design decisions

## 1. Dispatch only new work (FR-011)

- Decision — Set qualityRegistrationPending with the winning generated write in SummarySourceService.change. Register and clear the flag together after commit, then publish the assessment ID. Recover both flagged candidates and due assessments independently of RSS. Accept historical candidates by explicit ID only.
- Rationale — A crash between PostgreSQL commit and Redis publication must leave discoverable work. The existing worker cycle also processes sources, so quality recovery needs its own lifecycle. Registering within generation would discard an otherwise usable pair on registration failure.
- Alternatives considered — Enqueue alone loses work. Scanning EXTRACTED or filtering by updatedAt would silently bill historical candidates and miss later processing states.

## 2. Identify exact versions (FR-001, FR-007–009)

- Decision — Key work by candidate, canonical content fingerprint and immutable rubric version. Compare persisted inputs at dispatch and completion. Qualify current reads by the same identity.
- Rationale — Processing status, approval and generic modification times can change independently. Identical deliveries should reuse a result.
- Alternatives considered — Candidate ID alone admits obsolete results. Copying full source text into queue messages or results increases exposure and storage.

## 3. Own the retry budget (FR-002, FR-012)

- Decision — Reserve calls durably before inference. Disable automatic provider retries for quality requests only. Use one BullMQ attempt per delivery and explicit persisted retry eligibility.
- Rationale — Existing OpenAIClient.prompt uses responses.create without request options. SDK, queue and restart retries could multiply. An expired in-flight reservation cannot establish whether a valid response was already received.
- Alternatives considered — Counting only errors after a call cannot bound crash recovery. Stop uncertain attempts with an operational error. Retry only the persistence of a known valid result while still owned.

## 4. Score locally (FR-003–006)

- Decision — Use the existing 004 model baseline and a dedicated evaluator prompt. Request dimension scores, language assessment and grounded findings jointly. Validate locally and compare integer hundredths.
- Rationale — Deterministic arithmetic makes thresholds reproducible. With integer scores and these weights the smallest possible increment is 0.05. Preserve US1 scenario 3 with direct boundary inputs and test reachable scores end to end.
- Alternatives considered — Model-selected totals can contradict the rubric. Separate calls duplicate source tokens and miss pair inconsistencies.

## 5. Measure editorial quality independently (FR-010)

- Decision — Use a frozen 40-pair human-labeled benchmark, separate from synthetic control-flow checks. Keep reference labels blind to the evaluator. Human adjudication matches reported findings to specific inserted defects. Freeze a calibration source manifest to catch rewritten pairs. Explicit MISSED decisions distinguish omissions from pending reviews. Human review verifies usefulness beyond structural validity.
- Rationale — A pair can contain several defects. A generic FAILED verdict does not establish which defects were detected.
- Alternatives considered — Self-grading or counting every defect in a failed pair as detected would inflate accuracy. Static fixtures alone cannot certify the model.
