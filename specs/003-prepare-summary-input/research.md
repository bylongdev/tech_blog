# Research and Decisions: Required-body Summary Input

## Enforce genuine body upstream and recheck downstream

**Decision** — Feature 001 owns native-field provenance, one-time cleaning, and rejection before RawArticle storage. Accept verified RSS `content:encoded` or native Atom `content`; description/summary/snippet aliases do not qualify. Feature 003 depends on that revision and reads persisted bodySource. Historical null provenance is unverified and must be rejected, never inferred from nonempty content.

**Rationale** — The installed rss-parser maps RSS description into generic item.content and generates snippets, so nonempty content does not prove a body. The user has made body a required input. Replacing it with description/title is incompatible with that rule and is removed from all 003 results and tasks.

**Alternatives considered** — Keep fallback sources; reject only after model invocation; or mark old content verified automatically. Each conceals an input/provenance failure. Full-page fetching is separate work and not a recovery path here.

## Share policy without double-cleaning

**Decision** — Reuse the pure ArticleBodySource/reason contracts and body helpers implemented by 001 in `packages/shared`. Ingestion normalizes raw publisher markup/entities once; preparation validates already-normalized plain text for body presence, accepted origin, nonempty content, and the supported navigation-only policy. Do not run a second HTML stripping/entity decoding pass over stored literal code.

**Rationale** — A duplicated cleaner could diverge between admission and model input and corrupt text such as an encoded literal type parameter that ingestion already decoded. The same validator must determine eligibility at both boundaries.

**Supported scope** — Both specs use exactly Read more, Continue reading, Read full article, and Read the full article; match whole phrases case-insensitively with normalized whitespace and only whitespace or `. , ; : ! ? … › » →` around/between complete phrases. Other nonempty text remains eligible only when body provenance is verified. No word-count threshold or general-language classifier is added.

**Alternative considered** — Copy the old worker cleaner or accept arbitrary generic parser content. These lose shared policy or provenance.

## Keep reads and rejection writes in the database package

**Decision** — Add `SummarySourceService` in `packages/database/src/services/summary-source.service.ts`. Select candidate status plus related raw ID/source ID/title/link/content/bodySource. The worker service delegates through a constructor collaborator and the job maps stored fields explicitly. Do not select publisher description or embedding text as evidence.

**Rationale** — Initial and recovery producers currently use legacy rawArticleId to carry a candidate ID and send only a content snapshot. Loading the related committed row supplies provenance equally for initial, repaired, and already-waiting jobs. New database operations belong in the database package under AGENTS.md.

**Alternatives considered** — Expand both payloads or add Prisma logic in the worker. Those duplicate mappings, complicate legacy messages, or violate package boundaries.

## Persist terminal domain rejection, not a transient failure loop

**Decision** — Add CandidateStatus.REJECTED plus nullable rejectionReason/rejectedAt in a new forward migration after the 001 body-source migration. An eligible QUEUED/FAILED candidate is conditionally moved to REJECTED with a shared body reason and timestamp in one database operation, clearing generated summary/TL;DR. Preserve raw article data and candidate identity. A known rejected delivery short-circuits; automatic recovery excludes it. Completed/unrelated-stage candidates are not overwritten or replayed by this feature.

**Rationale** — Reusing FAILED would cause the existing recovery job to requeue a permanently invalid body. EXTRACTED/PROCESSED would falsely claim successful processing. Durable rejection retains visibility and availability without deleting historical rows. Prior partial generated output must not survive as a successful summary of invalid input.

**Alternatives considered** — Only log and return, leaving a QUEUED candidate repairable forever; silently drop the job; delete the raw article; or guess provenance. These lose operational visibility, repeat bad work, or destroy audit data.

**Failure policy** — Missing candidate, database errors, and failed rejection writes remain operational failures, with safe operator diagnostics and no reported successful outcome. Only a persisted domain rejection is acknowledged as handled. Conditional state guards protect terminal/completed rows and duplicate deliveries; this feature does not redesign successful concurrent AI execution.

## Keep AI strictly behind the body gate

**Decision** — The pure helper returns ready body input or an explicit rejection with a safe code; it produces no summary/TL;DR. Only ready results reach the existing agent. Move the metadata prompt from `apps/workers/agents/lib/prompts/meta-data-extracting.prompt.ts` to `apps/workers/agents/prompts/meta-data-extracting.prompt.ts` and update its agent import, leaving unrelated prompts alone.

**Rationale** — Generation cannot repair absent source material. A model must not be called to decide how to substitute a missing body. The affected prompt follows the repository directory rule while retaining the existing model, SDK, response schema, and valid-body output behavior.

**Alternative considered** — Generate headline-only output or call AI to classify a missing body. Both violate the required-body input gate.

## Verify CIA obligations with separate evidence

**Decision** — Use synthetic fixtures, temporary tsx/assert harnesses, recording model stubs with outbound calls blocked, disposable PostgreSQL/Redis, and injected read/write/log/model failures. Cover both the upstream 001 gate and 003 rejection lifecycle on their own branches. Keep verification tasks separate from implementation; add no new test framework or permanent suite unless requested.

**Rationale** — C requires safe diagnostics/data handling; I requires provenance and no substitution; A requires visible rejection with independent-job progress and no permanent-input retry loop. A document review can assess this design but cannot prove runtime CIA compliance.

**Alternative considered** — Treat historical optional-body tests or passing typechecks as evidence of the new body/provenance behavior. They do not exercise the revised contract.
