# Implementation Plan: Background Article Image Storage

- **Branch** — Planning on `dev`. Create `codex/002-article-image-storage` from `dev` before implementation.
- **Date** — 2026-12-07
- **Spec** — [Background Article Image Storage](spec.md)

## Summary

Run image discovery and downloads in a separate worker process. It waits for RSS fetching, normalization, and the article commit, then discovers stored image URLs. PostgreSQL records the association, original URL, relative file key, and processing state. New articles are picked up automatically after a one-time enablement cutoff. The owner can request one or more existing articles by ID.

## Technical Context

| Area | Design |
| --- | --- |
| Runtime | Existing Node.js 22 worker image, TypeScript ESM, and pnpm workspace |
| Dependencies | Prisma and PostgreSQL for durable state, BullMQ and Redis for delivery, Node HTTP(S) and `ipaddr.js` for validated destinations, and `sharp` for raster validation |
| File storage | Private named Docker volume `article_images` with files addressed by relative keys |
| Workload | Initial defaults of two concurrent downloads, a 30-second network deadline per attempt, and 10 MiB per image. See the [operating contract](contracts/image-worker.md) for format and retry limits. |
| Verification | Controlled fixtures, isolated PostgreSQL and Redis, and a disposable image volume. Keep test work independently reviewable and use the existing toolchain. |
| Scope | Private storage of originals. Thumbnail selection and public delivery are separate work. |

## Constitution Check

The design complies with the applicable principles. The image worker and owner command use only registered article URLs. Outbound requests and file validation treat inputs as untrusted. The database enforces one image record per article and URL. An image failure is visible without interrupting RSS ingestion. The plan covers one function, uses a dedicated implementation branch, and has independently verifiable acceptance scenarios. The AI summary display rule does not apply to this function.

## Project Structure

### Documentation

- [Research and decisions](research.md)
- [Data model](data-model.md)
- [Image worker operating contract](contracts/image-worker.md)
- [Verification guide](quickstart.md)

### Source Code

| Area | Planned work |
| --- | --- |
| `apps/workers/image-worker.ts` and `apps/workers/jobs/` | Add an independently started worker and a bounded discovery and dispatch loop. Read committed `RawArticle` rows and recover undispatched or abandoned work. |
| `apps/workers/queues/` | Add an `article-images` queue and worker. Use the existing Redis configuration and give the image producer a bounded connection failure policy. |
| `apps/workers/clients/image-http.client.ts` | Download bounded public HTTP(S) responses and check each destination before connecting. |
| `apps/workers/services/images/` | Own image state, validation, file publication, and recovery of interrupted attempts. |
| `apps/workers/jobs/request-article-images.job.ts` | Add a database-only operator command that accepts explicit stored article IDs. |
| `packages/database/prisma/schema.prisma` and `packages/database/prisma/migrations/` | Add `ArticleImage`, its relationship to `RawArticle`, and indexes for unique identity, discovery, and due work. |
| `package.json`, `apps/workers/package.json`, `pnpm-lock.yaml`, `docker-compose.yml`, `.env.example`, and `README.md` | Add worker and request commands, decoder dependency, optional Compose service, volume, and setup instructions. |

The current RSS process and AI queue listener remain independent. Run the verification guide before marking implementation complete.
