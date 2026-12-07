# Research and Decisions

## Discover image work after article storage

**Decision** — Use a separate image worker process in the current `apps/workers` workspace. Scan committed `RawArticle` rows by `createdAt` using a stable `ARTICLE_IMAGES_AUTO_FROM` cutoff. At first enablement, capture the cutoff between RSS cycles after pre-enable writes finish. Discover missing article and URL pairs in bounded batches. The owner command registers requests from explicitly selected article IDs, including IDs older than the cutoff.

**Rationale** — The RSS worker already stores image URLs with each normalized article. Post-save discovery leaves the RSS process free of image dependencies and makes articles saved during an image-worker outage discoverable when it returns. A bounded query for missing pairs avoids advancing a cursor past a row that was invisible during an earlier scan.

**Alternative considered** — Dispatch directly from RSS ingestion. This would need additional handling for the gap between article commit and queue publication and would add an image-specific failure path to ingestion.

## Persist one attempt policy

**Decision** — `ArticleImage` records become durable before enqueueing. Use BullMQ for delivery with a deterministic job ID per image and attempt generation. The database owns the retry budget of two retries, the fixed delay, the processing lease, and the terminal outcome. Claim only the next due generation. BullMQ runs one delivery attempt for each dispatched generation. The dispatcher reconciles eligible work after restart or queue loss.

**Rationale** — BullMQ job IDs deduplicate jobs while their IDs are still present in the queue. PostgreSQL keeps identity and retry state across job removal, Redis interruptions, and process restarts. [BullMQ job IDs](https://docs.bullmq.io/guide/jobs/job-ids)

**Alternative considered** — Rely on Redis retries and job IDs as the only state. That would make terminal outcomes and retry recovery depend on queue records that the repository currently removes after completion or failure.

## Keep original bytes on private persistent storage

**Decision** — Use a named Docker volume mounted only by the image worker. Save originals at a deterministic relative key. Stage each attempt on the same volume and publish the validated file without overwriting any existing final file. Update the database only after the file is published.

**Rationale** — A volume persists through container replacement, and a relative key keeps the database independent of the mount path. Publication with an atomic no-overwrite file link lets a retry adopt a complete file after an interruption between publication and database commit. [Docker volumes](https://docs.docker.com/engine/storage/volumes/) · [Node file links](https://nodejs.org/api/fs.html#fspromiseslinkexistingpath-newpath)

**Alternative considered** — Store image bytes in PostgreSQL. The selected design keeps metadata and worker state in the database while the data volume holds the binary files.

## Validate public downloads and raster images

**Decision** — Bind each HTTP(S) request to a checked public destination and revalidate redirects. Stream with a byte cap and a total network deadline. Admit JPEG, PNG, and static WebP from verified bytes. Use `sharp` with a decoded-pixel limit and strict full decoding. Preserve the original bytes after validation.

**Rationale** — A URL or response header alone cannot establish that a request is safe or that the payload is a valid image. Keeping the files private also limits exposure of metadata carried in original images. [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) · [sharp input options](https://sharp.pixelplumbing.com/api-constructor/) · [sharp input and decoding](https://sharp.pixelplumbing.com/api-input/)

**Alternative considered** — Trust a recognized file extension or an `image/*` response header. Neither verifies the received bytes or detects truncated images.
