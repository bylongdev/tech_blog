# Validate 006 after implementation

Run from the repository root. Commands prefixed wk:quality are planned interfaces. Use isolated Compose credentials, unused host ports and host-side DATABASE_URL, REDIS_HOST and REDIS_PORT pointing only to the disposable project. Keep the default application stack and live feeds disconnected. Start with controlled AI responses and no real provider key.

## 1. Storage and worker checks

```powershell
pnpm install --frozen-lockfile
docker compose -p techblog006check up -d --wait postgres redis
docker compose -p techblog006check port postgres 5432
docker compose -p techblog006check port redis 6379
```

Verify the mapped targets before migration. Check a fresh database and a separate 005 database containing synthetic completed pairs.

```powershell
pnpm --filter @techblog/database prisma validate
pnpm --filter @techblog/database prisma migrate deploy
pnpm --filter @techblog/database prisma migrate status
pnpm db:generate
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --skipLibCheck apps/workers/queues/workers/quality.worker.ts apps/workers/jobs/request-quality.job.ts apps/workers/jobs/benchmark-quality.job.ts
```

Expect no automatic assessment of historical rows. Confirm the migration preserves 005 approvals, generation counters and original text.

## 2. Controlled verification

The planned worker check command injects a recording evaluator and uses synthetic fixtures. It must refuse shared targets and real AI traffic, exercise the same job handlers and exit nonzero on a failed assertion.

```powershell
pnpm wk:quality:check
pnpm wk:quality:request --candidate-id $env:QUALITY_TEST_CANDIDATE_ID
```

The check prepares a historical fixture and reports its synthetic ID. Set QUALITY_TEST_CANDIDATE_ID to that ID before the second command. Run the request twice with the production listener stopped. Expect one pending identity. Exercise consumption with the controlled evaluator.

- US1 — Confirm one joint call and two complete cards, direct 85/85, 95/84.99, 70/90 and 99/69.99 decisions, and reachable 84.95 and 69.95 scores. Include high-score factual defects, disagreement between texts, ambiguous language, code, headline-only pairs, invalid evidence and embedded instructions.
- US2 — Verify a successful 004 commit, rollback, ineligible input, duplicate delivery, delayed result after input change, stale ownership, Redis interruption and restart. Confirm no automatic backfill. In RSS-only mode confirm no provider or quality consumer starts. Fail registration after commit, verify the pair and flag survive, restart, race recovery with immediate registration and check one row, cleared flag and no repeated generation. Rollback must create no new flag.
- Inject timeout then malformed output then valid FAILED. Expect exactly three calls and no regeneration. Repeat with invalid third output, refusal, configuration error, lost acknowledgement and failed persistence. Compare actual provider call counts across restarts with the [retry rules](contracts/worker.md). Verify independent articles continue and all source, generation and approval fields stay unchanged by assessment.
- US3 — Exercise report arithmetic with controlled 19/20, 1/20 and 34/40 counts, then fail each boundary by one. Reject duplicate annotations, missing cases, leaked labels and incomplete results. These checks do not establish model quality.

## 3. Human benchmark

Prepare the [reference files](contracts/benchmark.md) in a private directory referenced by QUALITY_BENCHMARK_DIR. Freeze labels and rubric before the first live call. Use the approved provider configuration only for the explicit evaluate step. Budget 40 normal requests and up to 120 including eligible retries. Include calibration.jsonl. Verify missing, malformed and overlapping manifests stop evaluation with zero calls, including rewritten pairs.

```powershell
pnpm wk:quality:benchmark validate
pnpm wk:quality:benchmark evaluate
```

After blinded evaluation, supply matches.jsonl for every defect and reasons.jsonl for every predicted non-pass. Verify missing reviews block certification and one inadequate explanation fails SC-004. Run the offline report.

```powershell
pnpm wk:quality:benchmark report
```

Record aggregate SC-001 through SC-006 evidence, model and rubric version, actual call counts and unresolved errors. Mark certification pending if the frozen human set is unavailable. Never substitute synthetic expected outputs for human labels. Stop test processes, inspect the disposable project with docker compose -p techblog006check ps and clean up only its test resources.
