# Required-body Summary Input Verification

Date: 2026-12-09. Branch: `codex/003-prepare-summary-input`, based on verified ingestion checkpoint `20f33e7` on `codex/001-required-body`. This records completed T001–T017, not approval of generated summaries for display.

## Environment and commands

- Dedicated PostgreSQL 17 and Redis 7 containers on loopback ports 55473/56383, with synthetic credentials and fixtures. No existing application database was migrated or reset.
- `pnpm db:generate` passed with Prisma 7.8.0.
- `node packages/database/node_modules/prisma/build/index.js migrate deploy --config packages/database/prisma.config.ts` passed against both disposable verification databases after 001. The complete 22-migration chain also passed on a third, empty database; all 22 entries have a successful finish and no rollback.
- The upgrade database was built from the original 20-migration baseline and synthetic historical records, then received 001 and 003 in order. Historical IDs, body text, relationships, candidate status/summary were preserved; old bodySource and new rejection fields remained null.
- `pnpm be:typecheck` passed.
- Focused worker compilation passed with the command below. It includes ingestion/recovery paths and their shared/database imports.

```powershell
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --verbatimModuleSyntax --isolatedModules --noUncheckedSideEffectImports --moduleDetection force --skipLibCheck apps/workers/index.ts apps/workers/queues/workers/extracting.worker.ts
```

The local ignored harness ran with `node --import ./node_modules/tsx/dist/loader.mjs node_modules/.cache/body-verification/summary.ts`. It exercises the real helper/job/agent serialization boundary and real PostgreSQL/Redis/BullMQ, replacing only model responses with controlled fixtures. Outbound AI requests are blocked and counted; the observed count was zero. The harness adds no permanent framework or package command.

## Runtime acceptance evidence

All 12 harness groups passed. The following maps all nine spec scenarios to the required behavior and measurable outcomes.

| Scenario | Observed evidence | Requirements/outcomes |
| --- | --- | --- |
| US1.1 | Both RSS_CONTENT_ENCODED and ATOM_CONTENT preserve title/link/body/origin verbatim through preparation and agent serialization; valid output persists and reaches EXTRACTED. | FR-001, FR-002; SC-001 |
| US1.2 | Prepared/model input contains only body evidence and required attribution. Description/snippet sentinel data is absent; entities and literal code are not decoded or stripped a second time. | FR-001–FR-003; SC-001 |
| US1.3 | Short substantive and mixed article/navigation text remain ready; preparation is deterministic, preserves input, and imports with no database/Redis/AI credentials or side effects. Malformed fields fail explicitly. | FR-001, FR-002; SC-001 |
| US2.1 | Missing body with other metadata present returns MISSING_BODY, invokes no model, and has no replacement output. | FR-003, FR-004; SC-002 |
| US2.2 | Blank body and all four navigation phrases reject with the correct reason and zero model calls. Bounded case/separator/repeated-phrase variants share the policy verified by 001. | FR-002–FR-004; SC-002 |
| US2.3 | Nonempty historical text with null origin returns UNVERIFIED_BODY. No origin is guessed. | FR-003, FR-007; SC-002 |
| US3.1 | Real persistence records REJECTED with reason/time and clears partial summary and JSON TL;DR to SQL NULL. Raw rows remain exactly unchanged. The database constraint rejects incomplete rejection state. | FR-004–FR-007; SC-003 |
| US3.2 | Repeat and concurrent rejection preserve the first reason/time. Recovery excludes REJECTED; delayed initial/recovery producer writes cannot resurrect rejected or overwrite completed candidates. Legacy deliveries use committed source fields instead of queued snapshots. | FR-005, FR-007, FR-008; SC-003, SC-004 |
| US3.3 | Injected read/model/output-write/status-write/rejection-write/logging exceptions remain safe visible failures; no false EXTRACTED state is reported. A valid independent candidate completes. Rejection-log failure leaves the durable rejection intact and still fails that delivery. | FR-005–FR-008; SC-004 |

Additional cross-boundary checks:

- A real BullMQ consumer receives stale legacy snapshots: invalid committed data rejects; valid committed data supplies its current body to the recording model stub.
- Combined RSS ingestion → database → queue → consumer accepts only the genuine encoded body and completes extraction. Description-only input creates no new raw/candidate/AI work; the source records PARTIAL with its body reason. The fixture delays the producer acknowledgement until consumer completion to verify the queue-state race guard.
- Captured diagnostics contain none of the body/description/model/partial-output/stale-snapshot/credential sentinels. Operator errors retain candidate and processing-stage context without dumping provider/Prisma exceptions.
- [001 verification](../001-rss-ingestion/verification.md) separately covers parser field provenance, one-pass normalization, all bounded navigation variants, first-20 admission, ingestion deduplication, drop counts, and fetch-log failure isolation.

## Review and scope

`git diff --check` passed. No generated Prisma files, production fixtures, credentials, or new test framework are included. Checklist markers remain reviewer-owned and were not changed by implementation. Extension hooks are absent (`.specify/extensions.yml` does not exist).

These checks establish the specified admission/preparation/rejection behavior using synthetic fixtures and controlled model outputs. They do not measure real-provider summary quality, certify application-wide confidentiality/integrity/availability, or approve summary display. Historical null-origin rows are retained and rejected when consumed; repair/re-ingestion remains separate work. Deploy migrations 001 then 003 before running the changed workers.

## Convergence follow-up: T018–T019

Date: 2026-12-09. The earlier static/memory probe found an uncovered interleaving: a candidate selected as eligible could finish rejection before recovery's queue lookup, then still be republished. The original post-publication conditional status write protected the database but not the queue.

Recovery now uses database-owned `recoverIfEligible`: acquire the candidate row lock, read current eligibility, publish only eligible work, then commit QUEUED before releasing the lock. Rejection and successful completion updates take the same PostgreSQL row lock. Recovery uses a dedicated fail-fast producer policy with a five-second command/connect deadline, disabled offline buffering/reconnect/resend, and a 30-second transaction deadline. Other producers retain their existing policy. A failed/timed-out publication disconnects its Redis client before rollback releases the lock, cancelling deferred commands; the next independent candidate gets a fresh producer. Diagnostics remain safe and disconnected fail-fast producers finish cleanup locally.

The separate ignored fixture `node_modules/.cache/body-verification/recovery.ts` ran using:

```powershell
node --import ./node_modules/tsx/dist/loader.mjs node_modules/.cache/body-verification/recovery.ts
```

All **ten groups passed** against new dedicated PostgreSQL 17 / Redis 7 containers with synthetic data. The existing complete 22-migration chain deployed successfully to the empty fixture database; no schema/migration change was needed for this follow-up.

| Group | Actual observation | Traceability |
| --- | --- | --- |
| 1 | Candidate rejected after selection, prior delivery removed before lookup: no replacement job, zero model calls, original reason/time and raw row preserved. | FR-005, US3/AC2, T018 |
| 2 | Candidate completed after selection: no replacement job and EXTRACTED remains unchanged. | FR-005, FR-007, T018 |
| 3–4 | With recovery admitted first, real PostgreSQL lock-wait inspection proves rejection/completion block until publication finishes; later recovery does not invoke its publish callback. | FR-005, T018 |
| 5 | Publication exception rolls back, leaves FAILED, releases the row lock, and produces no queue job; missing candidate is an explicit error. | FR-005, SC-004 |
| 6 | Injected publication failure emits safe candidate/stage context; an independent valid sibling is still queued. | FR-006, FR-007, SC-004 |
| 7 | Disconnected recovery producer rejects without offline buffering or resend; no job is created. Default producers retain their previous retry policy. Fail-fast cleanup also completes. | T018, T019 |
| 8 | A real Redis CLIENT PAUSE WRITE exceeds the five-second command deadline. After rollback and rejection, resuming Redis creates no late replacement job because the failed publisher was disconnected before lock release. | FR-005, SC-003, T018, T019 |
| 9 | Real BullMQ consumer finishes the valid sibling with exactly one recording-model invocation; rejected repeat makes no extra model call and retains its original rejection time. | SC-003, SC-004 |
| 10 | Captured diagnostics contain none of the source/model/partial-output/stale-envelope/credential sentinels; outbound AI request count is zero. | FR-006, SC-004 |

Focused strict NodeNext worker checking and `pnpm be:typecheck` passed after the final timeout-cancellation and sibling-reconnection corrections. `git diff --check` passed. The fixture closes listeners/connections and removes its synthetic records. No real provider, production database, or publisher endpoint was used. These results extend the scoped evidence above; they do not establish application-wide CIA certification or summary quality approval.

## Code review follow-up: T020–T021

Date: 2026-12-09. Review identified one additional P2 deadline race. The original 30-second interactive transaction deadline included time waiting on the candidate row lock. With a real 28.5-second lock wait and three-second Redis write pause, the transaction expired with P2028, rejection committed at 30,232 ms, and the successful queue publication completed at 31,581 ms. This was not covered by the prior convergence fixtures.

The fix sets a transaction-local five-second PostgreSQL lock timeout and checks elapsed monotonic time before calling the publisher, reserving at least 15 seconds for Redis attempts and rollback. A busy/slow candidate fails safely before a late handoff; independent recovery continues through the existing safe failure path. No schema change is needed.

Separate ignored fixture commands:

```powershell
node --import ./node_modules/tsx/dist/loader.mjs node_modules/.cache/body-verification/review-deadline.ts
node --import ./node_modules/tsx/dist/loader.mjs node_modules/.cache/body-verification/recovery.ts
```

Both review-regression groups passed against dedicated PostgreSQL/Redis on ports 55474/56384: the real row-lock contention failed in 4,952 ms with zero publish calls and unchanged FAILED state; an injected 16-second delay returning the real locked source row triggered the remaining-budget guard before publication, and subsequent rejection succeeded with no queue job. The complete ten-group recovery fixture also passed again, including terminal/completed interleavings, Redis command-timeout cancellation, a disconnected producer followed by a valid sibling, real consumer completion, preserved reason/time/raw data, safe diagnostics, and zero outbound AI traffic.

Focused strict NodeNext worker compilation, `pnpm be:typecheck`, and `git diff --check` passed after the final fix. The unchanged 22-migration chain applied successfully to the empty review database. No application code was changed for other features, and all review data was synthetic. This review found no other actionable defect within feature 003's specified scope; it does not certify real-provider output quality or application-wide CIA properties.
