# Validate 006 after implementation

Run from the repository root. Use isolated Compose credentials, unused host ports and host-side DATABASE_URL, REDIS_HOST and REDIS_PORT pointing only to the disposable project. Keep the default application stack and live feeds disconnected. Start with controlled AI responses and no real provider key.

## 1. Storage and worker checks

```powershell
pnpm install --frozen-lockfile
$qualityEnv = Join-Path $env:TEMP "techblog006-$([guid]::NewGuid()).env"
$pgSecret = [guid]::NewGuid().ToString("N")
$redisSecret = [guid]::NewGuid().ToString("N")
@(
  "POSTGRES_USER=quality006", "POSTGRES_PASSWORD=$pgSecret", "POSTGRES_DB=quality006_fresh",
  "POSTGRES_PORT=55486", "REDIS_PASSWORD=$redisSecret", "REDIS_PORT=56386",
  "SESSION_SECRET=$([guid]::NewGuid().ToString('N'))"
) | Set-Content -LiteralPath $qualityEnv
$env:DATABASE_URL = "postgresql://quality006:$pgSecret@127.0.0.1:55486/quality006_fresh"
$env:REDIS_HOST = "127.0.0.1"
$env:REDIS_PORT = "56386"
$env:REDIS_PASSWORD = $redisSecret
$env:OPENAI_API_KEY = "test-only-quality006"
docker compose --env-file $qualityEnv -p techblog006check up -d --wait postgres redis
docker compose --env-file $qualityEnv -p techblog006check port postgres 5432
docker compose --env-file $qualityEnv -p techblog006check port redis 6379
```

Verify the mapped targets before migration. Create quality006_upgrade in the isolated PostgreSQL service and deploy through feature 005 there using the baseline revision. Seed one approved pair and one unapproved pair with synthetic data. Run the following on both databases, setting DATABASE_URL to the correct database for each check.

```powershell
pnpm --filter @techblog/database prisma validate
pnpm --filter @techblog/database prisma migrate deploy
pnpm --filter @techblog/database prisma migrate status
pnpm db:generate
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --skipLibCheck apps/workers/queues/workers/quality.worker.ts apps/workers/jobs/request-quality.job.ts apps/workers/jobs/benchmark-quality.job.ts
```

Expect no automatic assessment of historical rows. Confirm the migration preserves 005 approvals, generation counters and original text.

## 2. Controlled verification

The check command runs offline evaluator and benchmark fixtures by default. With QUALITY_TEST_DISPOSABLE=confirmed it also exercises persistence and the production handlers with a recording evaluator. The storage check permits only loopback PostgreSQL on port 55486 or 55487 with the quality006 user and a disposable quality006 database name.

```powershell
$env:QUALITY_TEST_DISPOSABLE = "confirmed"
pnpm wk:quality:check
# Set this from the synthetic ID printed by the preceding check.
$env:QUALITY_TEST_CANDIDATE_ID = "<printed-synthetic-id>"
pnpm wk:quality:request --candidate-id $env:QUALITY_TEST_CANDIDATE_ID
pnpm wk:quality:request --candidate-id $env:QUALITY_TEST_CANDIDATE_ID
```

Leave the production listener stopped while issuing both requests. Expect the same pending assessment ID both times. Verify an ID-only queue delivery against disposable Redis and use a controlled evaluator for consumption.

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

Record aggregate SC-001 through SC-006 evidence, model and rubric version, actual call counts and unresolved errors. Mark certification pending if the frozen human set is unavailable. Never substitute synthetic expected outputs for human labels. Stop test processes, inspect the disposable project with docker compose --env-file $qualityEnv -p techblog006check ps and clean up only its test resources. Use the same --env-file and project name with down --volumes, then remove the temporary env file.
