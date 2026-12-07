# Verify Background Article Image Storage

Run these checks after implementation on isolated PostgreSQL and Redis instances and a disposable image directory. Use synthetic article records and known image fixtures. For network-policy tests, inject the resolver and transport in the test harness so the production public-address policy remains active. A live download smoke test can use a public image fixture owned for testing.

1. Follow the [local infrastructure setup](../../README.md). Run `pnpm install`, `docker compose up -d postgres redis`, `pnpm db:generate`, and `pnpm db:migrate` against the isolated environment.
2. Seed at least two articles with image URLs dated before activation and one eligible article dated afterward. Include an article with no image URLs. Use a fresh activation timestamp between the older and newer records.
3. Configure the activation timestamp and disposable storage directory as described in the [operating contract](contracts/image-worker.md), then run `pnpm wk:images`. Use `pnpm wk:images:request <article-id>` for one older article. Use `pnpm db:studio` or the test harness to inspect outcomes.

| Coverage | Expected evidence |
| --- | --- |
| Eligibility | Newly saved articles get image work. An explicitly requested older article gets work and its unrequested peer remains untouched. An article without URLs initiates zero requests. |
| Isolation | An article is saved while an image response remains held open. Stop the image worker and confirm that article ingestion continues. Start it again and confirm that eligible newly committed articles are discovered. |
| Deduplication and retry | Repeated and concurrent deliveries leave one row and one file for the pair. A transient error can recover. A continuously failing image becomes `FAILED` after three attempts under default settings. Other images remain available. |
| Input rejection | An unsafe destination, invalid or truncated raster, unsupported format, over-limit stream, or over-limit decoded dimensions produces `REJECTED` with no retrievable image file. |
| Interrupted publication | Restart after interrupted transfer and after file publication with the database update withheld. A partial file stays unavailable. A complete file is reconciled with its row. |
| Persistent file storage | Restart the Compose image worker without replacing its volume. Stored files remain retrievable by relative key, and an article with multiple successful images retains each one. |

Record verification results for review alongside the implementation. Keep test changes independently reviewable on the implementation branch.
