# Verify RSS Article Ingestion

Run these revised checks after the open required-body tasks T014–T021 are implemented, using disposable dependencies and synthetic articles. Original verification results predate the body gate and do not establish compliance with this guide.

1. Install workspace dependencies with `pnpm install`. Configure the local database and Redis as described in the [project README](../../README.md). Start infrastructure with `docker compose up -d postgres redis` against the disposable environment, then run `pnpm db:generate` and `pnpm db:migrate`.
2. Configure controlled RSS and Atom feeds with genuine native bodies, description/summary-only entries, generated-snippet-only parser outputs, missing/blank/markup-only bodies, and each supported navigation-only body. Include substantive mixed body/navigation text and a short valid body. Make the parser's generic content alias nonempty for a description-only RSS entry and confirm it still fails provenance validation. Include more than 20 entries, a failing source, disabled RSS/HTML endpoints, a GUID-less body-qualified entry, and missing optional metadata among the first 20. HTTP-client checks use controlled endpoints; no original-article page fetching is required.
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
| Required body and provenance | Only genuine encoded RSS/native Atom bodies produce rows; store normalized content plus the exact verified bodySource. Description, summary, snippet, and title never replace body. The same rule applies with AI enabled or disabled. |
| Body rejection | For missing/unverified/empty/navigation-only body, observe the safe per-entry code and zero new raw articles, candidates, and AI deliveries. Test all four supported phrases and case/whitespace/allowed-separator variants. Valid siblings/sources continue. |
| Normalization meaning | Body consisting of markup plus `&nbsp;`, `&#160;`, or `&#xA0;` becomes empty and is rejected. Strip comments/script/style, preserve word boundaries, decode supported entities once, and preserve encoded literal code such as `&lt;T&gt;` as readable text. The downstream 003 validator must return that normalized text unchanged. |
| Persistence guard | A direct programmatic insert through the database-owned service with absent/unverified/unusable body is rejected before writing, even when normalization is bypassed. Valid source-scoped deduplication still works. |
| Logging | An all-rejected nonempty feed is PARTIAL with zero stored count, not an empty-feed success. Empty feed is SUCCESS. FetchLog failure produces safe operator-log context without raw text, credentials, or sensitive URLs and does not stop independent work. |
| Failure isolation | The failing feed has a recorded reason and reachable RSS feeds complete. Simulate a fetch-log write failure and confirm the worker reports it through its own logs and still stores valid articles. |
| Repeat run | Repeating a GUID or a URL fallback within a source adds zero rows and leaves the prior record unchanged, including when the publisher edits the title or the same original URL gains or loses its GUID. A second source can have its own record for the same URL. |
| No AI credentials | The startup run stores the records without starting AI consumers or enqueueing AI jobs. |
| Schedule | The first run starts at worker startup. The second begins five minutes after the previous worker cycle ends. |
| Upgrade | Existing record IDs and related candidates survive the migration. A legacy missing GUID uses its URL on a repeat. A migration failure on an invalid legacy URL preserves the previous schema and rows. |
| Body-source upgrade | A separate forward migration adds nullable bodySource; existing content/source values and IDs stay unchanged, unverified provenance stays null, and generated Prisma types match. No historical row is relabeled or deleted automatically. |

Record revised commands, case outcomes, counts, and migration evidence in `verification.md`. Keep targeted verification changes independently reviewable on the revision branch; no new test framework is required. Use the existing [repository checks](../../AGENTS.md). Feature 003 depends on verified completion of these new body checks, not historical T001–T013 checkmarks.
