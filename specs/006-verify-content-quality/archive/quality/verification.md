# Feature 006 verification

## Branch and scope

T001 passed on `codex/006-verify-content-quality` from baseline `46a14d7`. The Spec Kit selector points to this feature and the requirements checklist passed 16 of 16 items. Checks used synthetic fixtures. Live ingestion, live provider requests and deployment were outside this verification run.

## Storage and migration

Prisma schema validation and client generation passed. All 25 migrations applied in sequence to a fresh in-memory PostgreSQL instance. A separate upgraded instance was seeded at the 005 schema with one approved candidate and one unapproved historical pair. Migration 006 preserved the original candidate fields, text, approval, processing status and generation count. Both existing registration flags defaulted to false and zero assessment rows were created. The duplicate identity, invalid lifecycle mutations and cascading deletion checks passed.

The Docker CLI, a Docker service and a WSL distribution were unavailable. The Prisma migration engine returned a schema-engine error against the embedded PostgreSQL socket for `migrate deploy` or `migrate status`. The SQL checks above ran directly against PostgreSQL. The follow-up below records the native Prisma migration and Compose results.

## Controlled worker checks

- T014 passed with 13 controlled evaluator requests. One request produced both scorecards. Direct 85/85, 95/84.99, 70/90 and 99/69.99 outcomes matched the specification. Reachable 84.95 and 69.95 cards returned NEEDS_REVIEW and FAILED. High-scoring hard failures, cross-text contradiction, unknown language, headline-only equality, source instructions and malformed findings were checked.
- The storage suite passed through the Prisma adapter against isolated embedded PostgreSQL. A generation rollback created no registration flag. A committed pair survived a post-commit registration failure. Two concurrent registration paths produced one assessment and cleared its flag. A replaced pair kept its flag and rejected the old completion. Historical candidates required an explicit request.
- Duplicate and stale deliveries spent no extra calls. Timeout and malformed output followed by a valid FAILED result used three attempts. Three malformed results stopped in ERROR and a refusal used one attempt. Lost acknowledgement reused the already saved decision. A result-save failure stayed operational and the expired reservation finalized as UNKNOWN_COMPLETION. Simulated queue failure postponed a due row and a subsequent sweep republished it. Two real operator CLI requests with disposable Redis deliberately unreachable returned the same PENDING assessment ID and a bounded queue failure.
- The standalone listener exited in RSS-only mode with unreachable database and Redis targets. The manual request refused in RSS-only mode. The controlled SC-005 and SC-006 counters were zero for erroneous or partial passes, regeneration calls caused by assessment, and publication changes. The follow-up below records Redis consumption, worker restart and acknowledgement behavior.

## Offline benchmark

T028 passed using synthetic cases. Detection 19/20, false passes 1/20 and agreement 34/40 passed exact thresholds. Changing each result by one failed its threshold. Missing or invalid calibration evidence, overlapping sources with different outputs, duplicate or unmatched adjudication, missing outcomes, missing or inadequate actionability decisions and changed frozen inputs were rejected or blocked certification. An explicit MISSED decision and an absent decision gave distinct report evidence. Repeated reporting made no evaluator calls.

T031 is open. No private benchmark directory, frozen human labels or adjudication was available. No editorial certification is claimed.

Focused worker TypeScript and backend type checking passed. The whitespace check passed with the repository's existing CRLF worker file accounted for. The isolated embedded PostgreSQL process and temporary SQL verification harness were removed.

## PostgreSQL and Redis follow-up

- T002 and T007 passed on the isolated Compose project techblog006verify58431. PostgreSQL 17 and Redis 7 reported healthy on loopback ports 55486 and 56386. Prisma deployed all 25 migrations on a fresh database and only migration 006 on a database seeded after 005. Both databases reported up to date. Schema validation and client generation passed. Exact before-and-after snapshots confirmed both historical candidates, their original sources, approval and generation counts were preserved. Both flags defaulted to false, and the migration created zero assessments. Duplicate identity, invalid lifecycle updates and cascading deletion were checked on PostgreSQL.
- T023 passed. The controlled suite passed against native PostgreSQL, including rollback, registration failure and recovery, stale completion, lost acknowledgement and retry exhaustion. Two operator CLI requests with the consumer stopped returned the same PENDING assessment ID. Redis contained one deterministic ID-only job. Removing that job simulated lost delivery. The real BullMQ consumer recovered the assessment from PostgreSQL and acknowledged it after one controlled evaluator call. After a worker restart, a valid replay and a malformed envelope made zero additional calls. Candidate and publisher snapshots were identical after completion. No live provider calls or ingestion ran.
- T030 passed. Focused worker and backend type checks and the whitespace check passed. Controlled SC-004 through SC-006 evidence is recorded above. The dedicated Compose project, containers and volumes were removed and temporary verification files were deleted. T031 remains open for the human-labeled benchmark and adjudication.


## T031 live pilot and output-format follow-up

The first pilot used 40 synthetic cases, provisional labels, and four separate calibration articles. Rubric v1 returned one valid assessment and 39 INVALID_FORMAT errors after retries. Calibration reproduced a provider field path of tldr.points, which the worker rejected.

Rubric v4 limits provider fields to paths available in each pair and verifies evidence quotes against the source before storing offsets. Non-contradiction findings store one location. Contradiction findings retain two explicit conflicting fields. Offline evaluator and benchmark checks, the focused worker type check, and the whitespace check passed.

The v4 calibration returned four valid assessments on five attempts, with three matching provisional labels. On the same 40 cases and unchanged labels, v4 returned 40 valid assessments on 51 attempts with zero terminal errors. Exact agreement was 32/40 (80%), below the 85% target. Zero of the 20 provisional non-pass cases received PASSED. Six provisional PASSED cases and two provisional FAILED cases received NEEDS_REVIEW. Twenty defect decisions and 26 reason reviews await human adjudication. T031 remains open.


## T031 rebalanced draft pilot

The rebalanced 20/10/10 draft reused rubric v4 and the existing calibration sources. It returned 40 valid assessments in 48 attempts and zero terminal errors. Exact agreement with the draft labels was 30/40 (75%). Four of 20 draft non-pass cases received PASSED (20%). Both metrics missed their thresholds. One of the four false passes was a FAILED case with two inserted factual defects and no findings returned. All 20 defect decisions and 20 reason reviews are pending human adjudication. The earlier run was preserved and T031 remains open.

## Claim-audit regression

Rubric v5 requires a factual audit of every populated Summary and TL;DR field before scoring, using the existing single provider request. Contradicted and unsupported claims produce hard findings. Uncertainty blocks a pass. The scoring weights and 85-point pass threshold remain in effect.

T032 passed offline. The recording evaluator returned the original t031-40 scores of 86.75 and 85.25 with no separate findings. Its claim checks drove the false pair to FAILED. The corrected pair passed with the same scores and supported checks. Missing fields, invented claim excerpts and invalid evidence were rejected. A checked but unresolved claim required review. The offline benchmark checks and focused worker type check passed. No live provider calls ran for v5. T031 remains open.


## T031 claim-audit recovery and live gate

The saved synthetic v5 replies exposed two format failures. Claim text was compared byte for byte against the generated field, so a terminal period caused rejection. The evaluator also cited generated TL;DR text as if it were a verbatim source quote. Rubric v6 switched to numbered passages and resolved source offsets locally. The live v6 failure on the false case then exposed a separate structural issue: a supplemental PAIR_CONTRADICTION finding omitted the required second field even though the claim audit had already identified the grounded scope error.

Rubric v7 separates pair contradictions from ordinary findings and retains the numbered citations. The worker checks the selected passage IDs and derives the stored finding fields. The single-call path and threshold of 85 remain in effect. T033, the local worker type check and whitespace check passed.

Both live probes passed the requested gate on their first attempt. The erroneous t031-40 returned FAILED and the corrected copy returned PASSED. On the original, the evaluator identified the rollout-scope error and missed the separate elimination claim, including when the original appeared in the 40-case run. The v7 benchmark returned 40 valid results in 41 attempts and zero terminal errors. Agreement with the frozen provisional labels was 29/40 (72.5%). Eight of 20 provisional non-passes received PASSED, all from NEEDS_REVIEW. All ten provisional FAILED cases received FAILED. These results miss the agreement and false-pass thresholds. Twenty defect decisions and thirteen reason reviews require human adjudication. T031 remains open.

## Essential-coverage regression

Rubric v8 checks source-to-text coverage for Summary and TL;DR in the same provider request as claim checks and scoring. Essential omissions become source-linked ESSENTIAL_COVERAGE_MISSING findings and require NEEDS_REVIEW unless another rule already fails the pair. The 85-point threshold and the existing score weights remain in effect.

T034 passed offline. The recording evaluator returned the saved t031-21 totals of 95.75 and 93.25. When it marked the maintenance date and time missing from the TL;DR, the result was NEEDS_REVIEW. When that schedule was restored, the same totals produced PASSED. The t031-27 benchmark trade-off triggered separate findings for both texts. The regression also checked hard-failure precedence and rejected missing audits, unsupported checklist evidence and unknown passage IDs. The focused worker type check passed. No live evaluation ran under v8. The eight provisional NEEDS_REVIEW labels and T031 remain unchanged.


## Live essential-coverage gate

The v8 gate evaluated the original and corrected versions of t031-21 and t031-27. Both corrected versions returned PASSED on the first attempt. The original t031-21 returned INVALID_FORMAT after three attempts because each response marked at least one coverage idea MISSING without any source passage ID. The original t031-27 returned PASSED because neither coverage checklist included the 60 MB memory trade-off. The gate therefore matched two of four expected outcomes. The 40-case run was not started, the prior benchmark inputs were preserved, and T031 remains open.

## Shared source-first coverage checklist

Rubric v9 selects source ideas before assessing either output. Each idea has a single source passage ID and paired Summary and TL;DR decisions. A PRESENT decision must cite text in the correct generated field. The worker matches the excerpt after Unicode and whitespace normalization. A MISSING decision retains its source citation and blocks a pass. Optional ideas can be marked NOT_REQUIRED for one format.

T035 passed offline. The t031-21 fixture blocked a pass when the maintenance window appeared only in the Summary, and rejected both a cross-text citation and an excerpt absent from the cited TL;DR field. The t031-27 fixture marked the memory trade-off missing in both texts. Both corrected copies passed with their original scorecards. The focused worker type check and offline benchmark checks passed. No live AI calls ran under v9. T031 remains open.


## Live v9 coverage gate

The source-first gate matched one of four expected decisions. Both t031-21 variants produced FAILED: the evaluator placed source details omitted from generated text into claimChecks as unsupported assertions. The original t031-27 produced NEEDS_REVIEW with source-linked findings for the 60 MB peak-memory trade-off in both texts. The corrected t031-27 produced INVALID_FORMAT after three attempts. The first response added punctuation to an output excerpt, and the following responses returned blank reasons on PRESENT coverage decisions. The 40-case run was not started. Frozen labels and inputs were preserved, and T031 remains open.

