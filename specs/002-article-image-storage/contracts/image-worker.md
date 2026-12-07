# Image Worker Operating Contract

## Run and configuration

- `pnpm wk:images` starts image discovery and the download worker. The optional Compose service `image-worker` mounts the private `article_images` volume. Apply repository migrations before starting it.
- `ARTICLE_IMAGES_AUTO_FROM` is a required ISO 8601 UTC timestamp chosen once at initial enablement. Keep the same value across restarts so articles saved during downtime remain eligible.
- `ARTICLE_IMAGES_STORAGE_DIR` specifies the absolute volume mount or local test directory. `ARTICLE_IMAGES_MAX_ATTEMPTS` defaults to three total attempts, including the first.
- Initial limits are two concurrent downloads, 30 seconds across the request and redirects, three redirects, 10 MiB of received data, and 16 million decoded pixels. Accept JPEG, PNG, and static WebP. Retry delays start at 30 seconds, double after each failure, and stop increasing at five minutes. A processing claim expires after two minutes.
- Each request and redirect must reach a checked public HTTP(S) address. Reject credentials in URLs, private or special-use destinations, unsafe redirects, and invalid content. An unavailable image host, rate limit, or transient server or transport failure can be retried within the budget.

## Request existing articles

Run `pnpm wk:images:request <article-id> [<article-id> ...]` to register image work for one or more explicit article IDs. Reject the request before registering work if any IDs are unknown. Report articles without image URLs and return counts for newly registered and existing image work. The command requires PostgreSQL. The worker sends the persisted requests to Redis when available.

## Delivery and results

The `article-images` queue carries an image row ID and attempt generation. The database stores the URL and all durable processing state. Operators can inspect `ArticleImage` for outcomes and safe reasons. Stored originals are only accessible through the private volume in this increment.
