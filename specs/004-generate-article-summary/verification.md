# 004 verification

Baseline c939d8a. Isolated Compose project techblog004c939 on ports 55484 and 56384. Applied 22 migrations through 003. Synthetic fixtures only.

## Environment and checks

2026-12-14 on codex/004-generate-article-summary. The temporary .local-artifacts/004-summary/*.ts scripts are ignored local harnesses, run via pnpm exec tsx from the repository root. See [quickstart](quickstart.md) for scenarios. Controlled model calls used a stubbed responses.create with network fetch blocked. The provider probe ran separately.

- Prisma validate passed. The initial trial migration failed on CHECK syntax. Corrected the new migration to ADD CHECK, marked the failed trial rolled back on the disposable database and successfully deployed to both the seeded 003 baseline and empty fresh database. pnpm db:generate passed.
- Existing EXTRACTED summary and REJECTED reason survived with zero counters. PostgreSQL rejected ten invalid mutations covering missing lease fields, terminal ownership, out-of-range and inconsistent counts, insufficient evidence without reason/time, residual generated content and unrelated reason fields.
- pnpm be:typecheck, strict NodeNext worker compilation from quickstart and git diff --check passed.

## Scenario evidence

| Scenarios | Requirements and criteria | Observations |
| --- | --- | --- |
| US1.1–5 | FR-001–008, SC-001, SC-006 | controlled and sibling harnesses checked the committed input despite stale queue content, one combined request, full metadata with nullable event/subcategory, structured TL;DR, headline-only normalization, repeat skip and prompt guidance for language, attribution, uncertainty and untrusted input. |
| US2.1–2 | FR-009, FR-011–012, SC-003 | A valid insufficiency after malformed output cleared a seeded partial summary. Repeated delivery preserved the row. A recovery selection made before terminalization could not publish afterward. |
| US2.3–7 | FR-008–010, SC-002, SC-007 | controlled and boundary harnesses exercised malformed JSON, extra/missing keys, wrong types, mixed outcomes, enums, case-insensitive duplicates, blank fields and excessive points. Valid results stopped at calls 1, 2 or 3. Three invalid responses raised FORMAT_FAILED and repeats skipped. Refusal, incomplete output and timeout retained the count. Structurally valid weak prose used one call. Explicit context overflow raised INPUT_TOO_LONG once. Captured boundary logs excluded fixture sentinels. |
| US3.1–3 | FR-010–012, SC-002–004, SC-007 | recovery, sibling and extra harnesses injected read and outcome-write errors, preserving prior data. An independent candidate completed during a failed read. Failure before or after the third format commit recovered at two or three respectively. A timeout after two violations allowed later success with no extra format charge. |
| US3.4–5 | FR-002, FR-012, FR-014, SC-001 | Four body reasons rejected with zero AI calls. rss harness used a local feed and fetchSources(false) with an empty API key. One article persisted without a candidate. |
| US3.6 | FR-011–012, SC-004 | Simulated expiry and takeover at identical status/count for success, malformed, insufficient and oversized responses, before and after B saved. Late A could not mutate or release B. Separately injected failed renewal during a 31-second provider delay. A discarded its response and recovery completed. |
| Provider compatibility | FR-013, SC-005 | Initial TLS attempts could not connect. With NODE_USE_SYSTEM_CA=1, .local-artifacts/004-summary/live-samples.ts made one successful synthetic request with SDK retries disabled. The provider accepted the schema and the validated branch was generated. |

Real PostgreSQL contention prevented publication during a 6.2-second lock. A 6.5-second Redis write pause caused bounded handoff failure without a late job. Real initial and recovered BullMQ deliveries completed with controlled generation. Harnesses closed clients and removed synthetic test rows. Expiry, lost renewal and write failures were controlled injections. These checks measure structural acceptance and operational behavior only. Reader exposure remains gated on feature 005.

## Phase 7 verification

Used disposable PostgreSQL and Redis, synthetic articles and controlled model responses. Backend and focused worker type checks passed. No live provider or editorial quality evaluation was involved.

- T024 — The expiry check reproduced a stale write before the fix. A 350 ms delay after the locked read with 250 ms remaining then blocked all seven mutations, including renewal and release. A successor could claim the row. Controlled generation checks passed.
- T025 — Refusal, incomplete response, empty response, transport failure and lease loss produced distinct bounded diagnostics. No sentinel content appeared in logs and format counts stayed unchanged.
- T026 — Injected failures immediately before and after each of the three format commits. A new consumer saw counts 0/1/2 before commit and 1/2/3 after commit. Live leases blocked takeover until simulated expiry. With consistently malformed output, each pre-commit interruption required four total calls because the interrupted response was never recorded. Post-commit cases required three. All ended at FORMAT_FAILED with exactly three recorded failures and no calls on replay. Lock contention and Redis recovery checks passed.
- T027 — The approvedAt clause in T013 is deferred to [005](../005-article-visibility/spec.md). The 004 schema has no approval field. Before reader rollout, 005 must verify that insufficient evidence clears approval atomically and that unapproved articles remain hidden.
