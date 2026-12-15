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

