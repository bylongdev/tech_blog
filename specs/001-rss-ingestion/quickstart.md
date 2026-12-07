# Verify RSS Article Ingestion

Run these checks after implementation, using a disposable local database and controlled feeds containing synthetic articles.

1. Install workspace dependencies with `pnpm install`. Configure the local database and Redis as described in the [project README](../../README.md). Start infrastructure with `docker compose up -d postgres redis` against the disposable environment, then run `pnpm db:generate` and `pnpm db:migrate`.
2. Configure registered test sources with an enabled RSS feed containing more than 20 entries, an enabled RSS endpoint that fails, and disabled RSS and HTML endpoints whose requests can be counted. Use trusted HTTPS endpoints for HTTP-client integration checks. Include a GUID-less entry with a valid URL, a malformed entry, and an entry with optional fields omitted among the first 20.
3. Leave `OPENAI_API_KEY` empty in the isolated environment file. Start the worker from PowerShell with the AI mode disabled. Use `pnpm db:studio` in a second terminal and inspect the worker logs to verify rows and outcomes. Stop the worker after collecting scheduling evidence.

```powershell
$env:WORKER_AI_ENABLED = 'false'
Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
pnpm wk:dev
```

| Check | Expected result |
| --- | --- |
| Feed selection | Eligible RSS feeds are fetched. Disabled RSS and HTML endpoints receive no request. |
| Entry window | Only the first 20 entries in feed order are considered. A valid entry at position 21 is excluded even if an earlier entry is skipped. |
| Normalization | Valid entries retain the original URL and source attribution. Missing optional values remain absent. Malformed items have a reported reason and other valid entries are stored. |
| Failure isolation | The failing feed has a recorded reason and reachable RSS feeds complete. Simulate a fetch-log write failure and confirm the worker reports it through its own logs and still stores valid articles. |
| Repeat run | Repeating a GUID or a URL fallback within a source adds zero rows and leaves the prior record unchanged, including when the publisher edits the title or the same original URL gains or loses its GUID. A second source can have its own record for the same URL. |
| No AI credentials | The startup run stores the records without starting AI consumers or enqueueing AI jobs. |
| Schedule | The first run starts at worker startup. The second begins five minutes after the previous worker cycle ends. |
| Upgrade | Existing record IDs and related candidates survive the migration. A legacy missing GUID uses its URL on a repeat. A migration failure on an invalid legacy URL preserves the previous schema and rows. |

Record the results alongside the implementation review. Keep added regression checks independently reviewable in the same branch. Use the existing [repository checks](../../AGENTS.md) before completion.
