# Validate 006 after implementation

The schema commands below are planned. Run in a fresh PowerShell session from the repository root with Node 22, pnpm and Docker Compose. Use free ports, disposable credentials and synthetic fixtures only. Do not start live feeds or supply AI keys.

## Isolated setup

```powershell
pnpm install --frozen-lockfile
$pg = [guid]::NewGuid().ToString("N")
$env:POSTGRES_USER = "schema006"
$env:POSTGRES_DB = "schema006"
$env:POSTGRES_PASSWORD = $pg
$env:POSTGRES_PORT = "55496"
$env:REDIS_HOST = "127.0.0.1"
$env:REDIS_PORT = "56396"
$env:REDIS_PASSWORD = [guid]::NewGuid().ToString("N")
$env:SESSION_SECRET = [guid]::NewGuid().ToString("N")
$env:WORKER_AI_ENABLED = "false"
$env:DATABASE_URL = "postgresql://schema006:$pg@127.0.0.1:55496/schema006"
docker compose -p techblog006schema up -d --wait postgres redis
docker compose -p techblog006schema port postgres 5432
docker compose -p techblog006schema port redis 6379
```

Confirm mappings 55496 and 56396 and local targets before proceeding. Stop on any failed command. Repeat on a separate disposable upgrade database seeded from the pre-change migration baseline with approved and unapproved pairs, pending AI work and historical results.

```powershell
pnpm --filter @techblog/database prisma validate
pnpm --filter @techblog/database prisma migrate deploy
pnpm --filter @techblog/database prisma migrate status
pnpm db:generate
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --skipLibCheck apps/workers/jobs/check-summary-schema.job.ts apps/workers/jobs/request-summary-schema.job.ts apps/workers/checks/summary-schema-check.ts apps/workers/index.ts apps/workers/queues/queue-listener.ts apps/workers/jobs/benchmark-quality.job.ts apps/workers/jobs/request-quality.job.ts
pnpm wk:schema:check
```

The single `pnpm wk:schema:check` command must reject shared targets and block provider traffic. It starts an isolated listener, waits for readiness, seeds a synthetic historical candidate and invokes both [operator commands](contracts/worker.md) as subprocesses. Parse JSON and exit codes, poll status with a bounded timeout, repeat the request and verify one result per version. Fail on timeout or mismatch. Always stop the listener and child processes and close connections, including on failure. No manual input or second terminal is required.

## Acceptance evidence

- SC-001 — Compare the 004 wrapper with the schema check for 0–3 points, empty context, identical headline and summary, and one mutation per rule. Include extra fields, null, wrong types, blank values, malformed second point and four points. Confirm exact safe paths.
- SC-002 — Run twice, restart, race two claims and replace a pair during validation. Confirm historical lookup, no duplicate rows and no stale current result. A synthetic dependent reader receives only the current VALID snapshot. Block every other state. Return to A after B. Assert no new validation for unchanged VALID and INVALID, one fresh run for SUPERSEDED or changed rules and no automatic retry for ERROR.
- SC-003 — Mix known non-generation, malformed generated output and independent valid work. Interrupt registration, expire a lease and inject two transient failures across restart. Confirm third-attempt success or ERROR with no fourth attempt. Explicit rerun recovers ERROR. INVALID never retries automatically. Repeat the failure matrix separately before and after registration, including restart, expired claims, no fourth attempt and manual recovery of only the failed stage.
- SC-004 — Confirm zero provider calls and no text leaks, content edits, generation status changes or approval changes. Compare 005 visibility before and after. Historical pairs stay untouched until requested. Record redacted results in verification.md.

## Cutover rehearsal and rollback

Stop old producers and periodic recovery, globally pause article-quality through the existing BullMQ queue and let active jobs settle before cutover. Record waiting IDs, persisted flags, attempts and results. Retire old listeners. Apply migration, start new workers and restart twice. Confirm the queue stays paused, waiting work survives, new 004 commits schedule only schema checks and legacy live commands fail without AI calls. Rehearse registration and Redis outages separately.

For rollback stop new consumers and writers, preserve schema rows and queued work, and keep AI processing paused. Do not start old publishers or recovery without disabling their quality paths. Reconcile missed writes by explicit ID before resuming dependent processing. Stop test processes and inspect only the disposable project before cleanup.

```powershell
docker compose -p techblog006schema ps
docker compose -p techblog006schema down -v
git diff --check
```
