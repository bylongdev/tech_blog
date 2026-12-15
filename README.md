# Tech Blog

A TypeScript monorepo for ingesting technology news from multiple sources, processing article content, generating embeddings, and grouping related stories for downstream publishing workflows.

## ✨ Features

- Multi-source ingestion with source registration and RSS fetching
- Express backend API with session-based authentication and role-based access control
- Structured persistence with PostgreSQL + Prisma
- Queue-based background processing with BullMQ + Redis
- AI-powered embedding generation using OpenAI
- Candidate grouping workflow for related-article clustering
- Container-ready local infrastructure via Docker Compose

## 🧰 Tech Stack

- [TypeScript](https://www.typescriptlang.org/)
- [Node.js](https://nodejs.org/)
- [Express.js](https://expressjs.com/)
- [pnpm Workspaces](https://pnpm.io/workspaces)
- [Prisma](https://www.prisma.io/)
- [PostgreSQL](https://www.postgresql.org/)
- [Redis](https://redis.io/)
- [BullMQ](https://bullmq.io/)
- [OpenAI API](https://platform.openai.com/)
- [Docker Compose](https://docs.docker.com/compose/)

## 🚀 Deployment

This project is currently configured for local and self-hosted execution:

- **PostgreSQL** and **Redis** are provisioned via `docker-compose.yml`
- Worker processes run from the monorepo and connect to those services
- Backend API runs from the monorepo and uses PostgreSQL-backed sessions
- Database schema and migrations are managed with Prisma

### Local Runbook

1. Install Docker Desktop (or Docker Engine with the Compose plugin).
2. Clone the repository and create the local environment file:
   - `cp .env.example .env`
   - Replace the example PostgreSQL, Redis, and session credentials in `.env`.
   - Wrap any credential containing `$` in single quotes, for example `REDIS_PASSWORD='value$part'`.
3. Start the complete stack:
   - `docker compose up --build`
4. Open `http://localhost:3000`.

The backend health endpoint is `http://localhost:4000/api/v2/health` with the default port settings. Docker Compose uses this public endpoint to check backend readiness.

Compose builds dedicated backend, worker, and frontend images, installs dependencies, generates the Prisma client where needed, waits for PostgreSQL and Redis, applies migrations, registers sources, and then starts the application services. No host installation of Node.js or pnpm is required. The first registered account becomes `ADMIN` to bootstrap role-protected routes.

All credentials are read from the ignored root `.env` file; none are stored in `docker-compose.yml`. OpenAI-backed worker jobs require a real `OPENAI_API_KEY`, but that variable may remain empty when those jobs are not used. The port variables are optional overrides. Docker Compose derives each application's database URL from the PostgreSQL credentials and connects it to the internal `postgres` service; `DATABASE_URL` in `.env` is for host-based development.

Useful commands:

- Start in the background: `docker compose up --build -d`
- View service status: `docker compose ps`
- Follow logs: `docker compose logs -f`
- Stop services while preserving data: `docker compose down`
- Stop services and delete local database/queue data: `docker compose down --volumes`
- Run only infrastructure for host-based development: `docker compose up -d postgres redis`

For host-based development, install dependencies with `pnpm install`, configure the variables shown in `.env.example`, generate the Prisma client with `pnpm db:generate`, and run migrations with `pnpm db:migrate`.

Set `WORKER_AI_ENABLED=false` for RSS-only ingestion. The worker stores standardized articles in PostgreSQL with `OPENAI_API_KEY` unset and skips AI queues and candidate requeueing. The default `true` keeps metadata extraction enabled. The first ingestion cycle starts with the worker. Each following cycle starts five minutes after the previous worker cycle ends.

Every new article requires a usable publisher body and its verified origin: RSS `content:encoded` or native Atom `content`. RSS description, Atom summary, snippets, and title do not replace body. Ingestion cleans publisher markup once, rejects missing/unverified/empty/navigation-only bodies before storing a `RawArticle` or creating candidate/AI work, and records safe rejection codes with source and entry position. Valid siblings and independent sources continue. A fetched batch with rejected entries is `PARTIAL`, even when no articles are stored; an empty feed remains `SUCCESS`.

Apply the forward body-origin migration before running the revised worker and regenerate the Prisma client for host development. Existing rows retain their content and a null `bodySource` unless independently verified; the migration does not guess provenance or delete historical data. Use the [required-body ingestion checks](specs/001-rss-ingestion/quickstart.md) against disposable dependencies before rollout.

AI extraction reloads the committed article through its candidate and uses only verified body text with the original title/link. It ignores legacy queued content snapshots and never substitutes description or title for a missing body. Invalid historical/bypass input becomes terminal `REJECTED` with a safe reason and timestamp; partial generated summary/TL;DR is cleared, raw publisher data is retained, and automatic reconciliation does not retry it. Rejection is logged with identifiers/codes while independent valid jobs continue. Operational read/model/write failures remain visible failures. Recovery rechecks eligibility under a candidate row lock while publishing, so concurrent rejection/completion cannot be followed by a stale recovery handoff. Its Redis producer uses five-second command deadlines without offline buffering or automatic resend. Failed publication disconnects before releasing the lock to cancel deferred commands; handoff errors are logged and independent candidates use a fresh connection. Recovery caps row-lock waits at five seconds and checks that enough transaction time remains before publishing. Apply the candidate-rejection migration after the body-origin migration before starting the new extraction consumer. See [the summary-input verification guide](specs/003-prepare-summary-input/quickstart.md); input readiness is not summary approval for display.

### Combined article generation (004)

Each extraction attempt sends one verified body to the existing model for metadata, TL;DR and summary together. The worker validates the response structure before saving the complete result and `EXTRACTED` status atomically. Editorial review and approval are separate. Successful extraction alone never publishes an article.

Only malformed JSON or an invalid output contract triggers up to two additional combined attempts. The third recorded violation commits `FORMAT_FAILED` and raises an error. A valid insufficient-evidence response ends as `NOT_SUMMARIZABLE`. An explicit provider input-length rejection ends as `INPUT_TOO_LONG` and raises an error without truncation. None of these terminal outcomes is automatically requeued.

The worker renews a two-minute claim every 30 seconds. A replacement worker can claim expired work. Only the current owner can record a format failure or finalize a result. Interruptions, refusals and infrastructure errors do not consume the format budget. Operational recovery and transport retries can add requests and cost.

For upgrade, drain old extraction workers, apply the combined-generation migration after 003, regenerate the Prisma client and start matching worker versions together. No new credentials or queues are needed. See the [004 verification guide](specs/004-generate-article-summary/quickstart.md).

### Article visibility (005)

Set `SERVER_API_URL` to the backend origin reachable from the frontend server. The homepage requests fresh pages via `/api/articles`. Public `GET /api/v2/articles` returns up to ten approved candidates per page for every role. Omit `skip` or supply one unsigned decimal offset up to 2147483647. Invalid offsets return 400.

The migration leaves historical and new candidates unverified. An empty feed is expected until separate editorial approval exists. Management list and detail views show read-only Verified or Unverified labels independently of processing status. Only administrators can inspect unverified candidates. No approval action is provided here.

Keep public traffic isolated while applying the forward migration, generating the Prisma client and replacing every worker and backend instance. Deploy the frontend after the management API supports `isVerified`. Clear cached reader responses and verify the empty unapproved feed, pagination and role checks using the [005 guide](specs/005-article-visibility/quickstart.md) before reopening. Keep approval disabled until all writers invalidate it atomically on content replacement or removal. If rollback is necessary, isolate readers and pause approvals until compatible builds are restored.

### Summary and TL;DR quality assessment

With AI workers enabled, each newly committed summary and TL;DR is assessed together against the verified publisher title and body. PostgreSQL tracks the exact input version and rubric, separate scores for both texts and the pair's outcome. Quality outcomes are advisory. The worker never uses them to approve, retract or regenerate an article.

The queue is `article-quality` and carries only the assessment ID. The listener recovers due assessments and post-commit registration flags at startup and every 60 seconds. Each assessment reserves at most three requests. Transient provider errors and invalid scorecards can retry after 5 and 30 seconds, or later when the provider requests a longer delay. An expired lease with an uncertain call becomes `UNKNOWN_COMPLETION`. Repeating the command for the same input and rubric reuses the existing state, including terminal errors. A queue outage leaves committed work available for recovery.

- Run `pnpm wk:quality:request --candidate-id <id>` to assess one historical candidate. The command reports its assessment ID, state and bounded reason when applicable. There is no historical backfill.
- Run `pnpm wk:quality:check` for controlled evaluator and benchmark checks. For disposable PostgreSQL and Redis checks, use the [archived quality quickstart](specs/006-verify-content-quality/archive/quality/quickstart.md).
- Set `QUALITY_BENCHMARK_DIR` to a private absolute directory outside the checkout. Use `pnpm wk:quality:benchmark validate`, `evaluate` or `report`. Only `evaluate` calls the provider. Preserve the hidden `.quality-run` directory to resume safely. Model results and human judgments remain in the private directory.
- `WORKER_AI_ENABLED=false` excludes quality assessment and the other AI workers. Enabled consumers and explicit paid evaluation use `OPENAI_API_KEY`.

Before rollout, drain all existing 004 extraction writers. Apply the additive migration, regenerate the Prisma client for host development and start the updated worker. Verify a newly committed pair receives an assessment and a historical pair remains idle until requested. If reverting workers, pause the quality listener and keep its tables and registration flags. On resuming 006, recover flagged pairs and due work. Pairs generated by old writers during the rollback window lack registration flags. Reconcile those by explicitly requesting the verified candidate IDs from that window.

### Download article images in the background

Apply database migrations before starting the image worker. At first enablement, set `ARTICLE_IMAGES_AUTO_FROM` to a UTC timestamp between completed RSS cycles after existing article writes finish. Keep that timestamp across restarts. Start the optional image service with `docker compose --profile article-images up -d --build image-worker`. Its private `article_images` volume holds the files. For host-based development, set `ARTICLE_IMAGES_STORAGE_DIR` to an absolute private directory and start `pnpm wk:images`.

Newly saved articles are discovered after their database transactions commit. For older articles, run `pnpm wk:images:request <article-id> [<article-id> ...]`. This database-only command registers selected image work. The `article-images` queue delivers due work to the independent image worker, which records outcomes in `ArticleImage`. An image request can fail without delaying RSS ingestion. Temporary errors are retried twice with a 30-second delay.

Use [the image verification guide](specs/002-article-image-storage/quickstart.md) with disposable dependencies before rollout.

### Protect staged changes

Gitleaks is required for every commit. Set up the pre-commit hook in each new clone before making the first commit.

Install [Gitleaks](https://github.com/gitleaks/gitleaks#installing) and make it available on your `PATH`. Check `git config --get core.hooksPath` for existing hooks, then set `git config --local core.hooksPath .githooks` if the repository can use its own hook directory. If you already use a custom hook directory, invoke the repository hook from your existing pre-commit hook.

On macOS and Linux, ensure the hook is executable with `chmod +x .githooks/pre-commit`.

The hook checks staged changes, blocks common local environment and key files, and runs Gitleaks with credential values redacted. `.env.example` is allowed by the path check and is still scanned. Use synthetic fixtures and inspect the staged changes for personal or internal data that may lack recognizable secret patterns.

## 🧠 Lessons Learned

Building this pipeline reinforces several backend engineering principles:

- Designing idempotent ingestion and source registration flows
- Keeping asynchronous processing reliable through queue-based orchestration
- Structuring article normalization for downstream AI processing
- Coordinating database state transitions across ingestion, embedding, and grouping stages
- Managing local AI + cloud AI integrations in one system

### 💪 Challenges

- **Data quality variability across feeds:** handled with normalized cleaning and candidate preparation
- **Async workflow coordination:** solved through explicit queue jobs and status transitions
- **Environment consistency:** improved with Dockerized service dependencies and workspace scripts
- **Embedding lifecycle reliability:** addressed through staged processing and persistent candidate states

## 👩‍💻 Author

**Long Nguyen**  
Software Engineer

- 🌐 [LinkedIn](https://www.linkedin.com/in/longngdev/)
