# Validate 005 after implementation

Run from the repository root with pnpm dependencies installed and Docker available. Use a fresh Compose project and dedicated shell environments with disposable credentials, unused POSTGRES_PORT and REDIS_PORT, and host-side DATABASE_URL and Redis settings pointing only to those mapped ports. Set the backend session configuration and frontend origins per README. The homepage proxy uses SERVER_API_URL. For the local scripts use a dedicated PostgreSQL database named verify on 127.0.0.1 port 55485, WORKER_AI_ENABLED=false, an isolated SESSION_SECRET, BACKEND_PORT=4055 and FRONTEND_ORIGIN=http://localhost:3055. Run the frontend with pnpm --filter @techblog/frontend exec next dev -p 3055. The scripts replace synthetic records and must never run against existing data. Set SERVER_API_URL and TECHBLOG_TEST_ORIGIN to the isolated backend origin. Never point these checks at a shared database.

## Setup

```powershell
docker compose -p techblog005check up -d --wait postgres redis
docker compose -p techblog005check port postgres 5432
docker compose -p techblog005check port redis 6379
```

Confirm target host, database and mapped ports before migration. For the upgrade check first use the 004 migration set on a disposable database with historical candidates. Return to the 005 checkout for the following commands. Repeat with a fresh empty database for clean installation.

```powershell
pnpm --filter @techblog/database prisma validate
pnpm --filter @techblog/database prisma migrate deploy
pnpm --filter @techblog/database prisma migrate status
pnpm db:generate
pnpm be:typecheck
pnpm exec tsc --noEmit --ignoreConfig --module nodenext --moduleResolution nodenext --target esnext --types node --strict --skipLibCheck apps/workers/queues/workers/extracting.worker.ts
pnpm --filter @techblog/frontend lint
pnpm --filter @techblog/frontend build
git diff --check
```

Start pnpm be:dev and the frontend command above in separate configured shells. Use synthetic accounts with ADMIN and USER roles and a separate guest session. Use the separate 005 verification task to prepare fixtures and exercise controlled writes, with live AI and feed requests disabled. For interactive fixture inspection run pnpm db:studio against the same isolated database.

## Local checks

Prepare the four local scripts in T005 of [tasks.md](tasks.md) before running these commands. They are excluded from Git and must be recreated on a fresh checkout. Use only isolated targets and synthetic sessions. Run the fixture script to restore the baseline and mixed collection before each suite as needed. Start both apps before the HTTP checks. Keep browser checks below separate.

```powershell
pnpm exec tsx .local-artifacts/005-visibility/fixtures.ts
pnpm exec tsx .local-artifacts/005-visibility/reader-visibility.ts
pnpm exec tsx .local-artifacts/005-visibility/admin-visibility.ts --ui
pnpm exec tsx .local-artifacts/005-visibility/approval-invalidation.ts --integrated
```

## US1 and US2 — reader and administrator access

1. Verify zero grants after upgrade. Create or complete a collection of 100 unverified candidates with unique synthetic markers, mixed processing states and some equal creation times. Include queued, failed and rejected cases. Add one RSS entry without a candidate. Confirm an empty homepage and public list.
2. In fixtures only, assign approval timestamps to 11 completed candidates interleaved with hidden rows. Keep another completed candidate unverified. Run the following from PowerShell.

```powershell
$base = $env:TECHBLOG_TEST_ORIGIN
$pages = foreach ($offset in 0,10,20) {
  Invoke-RestMethod "$base/api/v2/articles?skip=$offset"
}
$pages | ForEach-Object { @($_.articles).Count }
($pages.articles.id | Sort-Object -Unique).Count
Invoke-RestMethod "$base/api/v2/articles"
```

3. Expect 10, 1, 0 and 11 distinct IDs matching the approved set exactly. Omitted skip matches page one. Inspect full responses for hidden markers. Repeat for all roles, changed headers and query attempts. Check invalid offsets, unknown and hidden detail IDs and a controlled database failure per the [reader contract](contracts/reader-visibility.md). Verify homepage load more, repeated refresh, category changes and a delayed obsolete response without duplicate or hidden cards.
4. Exercise both [admin operations](contracts/admin-visibility.md) with each session. Confirm guest 401 and USER 403. ADMIN must find all 100 candidate IDs and open each detail, with 11 Verified and 89 Unverified in both views. Check labels separately from processing status and verify RSS-only ID lookup returns 404. Confirm inspection leaves the approved set unchanged. No approval actions or verification filters should appear.

## US3 — current version only

Use fresh controlled fixtures for each [state transition](data-model.md). Include an approved claimable QUEUED or FAILED candidate to exercise guarded mutations and a completed candidate to demonstrate skipped redelivery. After invalidation, verify every new response including load more excludes the article. Previously rendered cards may remain until a fresh browse. No manual status change in production is required.

- Check successful replacement, body rejection, insufficient evidence, overflow and third format failure. After each commit verify a cleared timestamp, an Unverified admin label and absence from the next public browse. A concurrent reader must never see replacement content under earlier approval.
- Check first and second format failures, renewal, release, operational interruption, rollback, duplicate delivery and expired or losing ownership. Compare the timestamp and visible content with the last committed winner. Repeat after restart.
- Simulate fresh approval only in fixtures. Confirm both views change together on refresh. Verify an ordinary new successful generation stays hidden.

Record redacted outcomes for SC-001 through SC-005. Stop local processes and remove only the disposable project after confirming its identity with docker compose -p techblog005check ps.

## Phase 7 replay

Run approval-invalidation.ts with --integrated first. Expect a preserved duplicate and five fresh process checks before recovery. Then run the following command separately for each step, replacing baseline with skip, replace and approve in order. Do not reseed between steps.

```powershell
pnpm exec tsx .local-artifacts/005-visibility/approval-invalidation.ts --page-two baseline
```

After each command, sign in as a synthetic administrator and reopen the homepage. Load the second page and check Article 100. Refresh the management table and open /admin/dashboard/articles/c100. Compare both labels and the summary with the [Phase 7 outcomes](verification.md). The script checks offsets 0, 10 and 20 for guest, USER and ADMIN against the same database. Only the fixture grants approval.
