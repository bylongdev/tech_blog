# Verification guide for 004

Run from the repository root. The scripts in `.local-artifacts/004-summary/` are local only and excluded from Git and Docker builds. Run them one at a time. Only `live-samples.ts` calls the real AI provider. Controlled database checks expect port 55484, database verify and a synthetic source with ID s. Use a disposable Compose project with unused ports, isolated credentials and host settings pointing only to that project's PostgreSQL and Redis. Confirm target identity before applying migrations. Keep real AI traffic blocked for controlled checks. Use synthetic fixtures only.

```powershell
docker compose -p techblog004 up -d --wait postgres redis
pnpm --filter @techblog/database prisma validate
pnpm --filter @techblog/database prisma migrate deploy
pnpm db:generate
pnpm be:typecheck
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --verbatimModuleSyntax --isolatedModules --noUncheckedSideEffectImports --moduleDetection force --skipLibCheck apps/workers/index.ts apps/workers/queues/workers/extracting.worker.ts
git diff --check
```

Repeat deployment on a separate disposable 003 baseline with synthetic completed and rejected rows. Compare before/after and test invalid reason, missing time, nonempty generated data on terminal rows and reason fields on unrelated states. Expect unchanged history and rejected invalid writes. Test counts −1 and 4, count three without FORMAT_FAILED, and FORMAT_FAILED below three. All must fail.

## Controlled checks

Create temporary harnesses during separate verification tasks, following the [003 workflow](../003-prepare-summary-input/quickstart.md). The filenames below are planned local files. Close all connections in finally blocks.

```powershell
pnpm exec tsx .local-artifacts/004-summary/controlled.ts
```

1. US1 / SC-001. Drive the actual consumer with a recording client. Inspect one serialized body and one call per eligible attempt. Assert exact persisted fields and association for full and headline-only responses. Exercise legacy snapshots, recovery and all four invalid-body cases with zero calls for rejections. Inspect language, attribution and anti-injection instructions separately from article data. Check output format and schema without judging generated prose.
2. US2 / SC-002–003. Inject missing, extra, mistyped, mixed, blank, duplicate, out-of-list and over-limit values, refusal and timeout. Retry only format violations per SC-007. Never save an invalid response. Seed partial fields and return valid insufficiency. Check full clearing, reason/time, raw preservation and zero new calls or jobs on repeat.
3. US3 / SC-004. Inject read and both finalization failures. Race stale success against terminal writes in both orders. Pause recovery after selection, commit terminal state, resume and inspect Redis. Repeat 003 lock contention, late producer and timeout cases. Confirm no resurrection, safe logs without sentinel leaks and valid sibling completion. Check RSS-only startup with WORKER_AI_ENABLED=false and no key using isolated fixture feeds.

Pause A during generation, disconnect its database access and fail renewal. Let the lease expire, then claim with B at identical status and count. Reconnect A and deliver its late response before B saves. Repeat after B saves, covering success, malformed output, insufficiency and oversized input. Check that A cannot increment, finalize, release B, retry or log success. Verify B completes, a live lease blocks competitors and expired work recovers. Exercise stale token and expiry checks directly against the database even if local cancellation already stopped A.

## Format retry and provider checks

Run the controlled harness with invalid JSON and structurally invalid objects. Verify SC-007 counts, both valid branches after retry, concurrent delivery, restart between attempts, failed terminal writes and recovery at the cap. Assert a thrown safe error on exhaustion. Check that refusal, provider failure and valid but inaccurate prose do not enter the format loop.

Run pnpm exec tsx .local-artifacts/004-summary/recovery.ts. After two committed violations interrupt the next call before a response, then recover with a valid response. Expect success with count two. Inject a failed third write and an uncertain committed third write separately. Reload counts two and three respectively. Only the former may resume. Verify no competing delivery increments the same failure twice.

Reject OpenAI and padded openai in one list while retaining a single OpenAI unchanged. Simulate explicit input overflow and assert INPUT_TOO_LONG, unchanged count, no generated fields, a safe thrown error and zero retries or requeues. An unrelated provider error must stay operational.

With configured credentials run pnpm exec tsx .local-artifacts/004-summary/live-samples.ts against a synthetic article. Record schema acceptance, outcome and request counts separately from transport retries. Defer editorial evaluation.

Stop the isolated stack with `docker compose -p techblog004 down` after closing harnesses and cleaning synthetic records.
