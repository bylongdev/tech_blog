# Data Model: Required-body Summary Input

## Upstream article invariant

Feature 001's verified body revision owns normalization and `RawArticle.bodySource`. New inserts require normalized content plus verified `RSS_CONTENT_ENCODED` or `ATOM_CONTENT` origin. RSS description/Atom summary/snippets are optional metadata, not body. Historical content/bodySource may be null and remains unchanged. Do not infer a backfill or delete old records. See the [001 data model](../001-rss-ingestion/data-model.md).

## Source projection

`packages/database/src/services/summary-source.service.ts` resolves the legacy queue payload's rawArticleId as an ArticleCandidate ID. It selects candidate ID/status/rejection fields and related raw article ID/source ID/title/link/content/bodySource. Do not select description, embeddingText, rawHtml, or generated summary as input evidence. The database package owns all new reads/rejection writes; the worker service delegates, and the job explicitly maps the stored projection to shared preparation DTOs.

## Shared preparation contracts

Define `PrepareSummaryInputDto` and `PreparedSummaryInputResult` in `packages/shared/DTO/summary-input.dto.ts`, exported through `packages/shared/index.ts`. Reuse `ArticleBodySource` and shared body rejection reasons from feature 001.

| Input field | Constraint |
| --- | --- |
| title, link | Required strings with a usable title and original HTTP(S) link; preserve valid strings verbatim. Invalid required fields throw explicit input errors without logging their raw values. |
| body | Optional nullable string for historical/bypass validation; no substitution. A non-string non-null value is a malformed-input error, not a successful fallback. |
| bodySource | Optional nullable accepted publisher-body origin; a missing/unknown origin cannot establish verified body. |

| Result | Constraint |
| --- | --- |
| ready | `status: "ready"`, `source: "body"`, original title/link, `bodySource` in `RSS_CONTENT_ENCODED`/`ATOM_CONTENT`, and nonempty normalized `text` from body only. |
| rejected | `status: "rejected"` and one shared body rejection reason. No selected text, replacement source, generated summary, or TL;DR. |

Only the ready member may enter the model agent. Preparation is deterministic and side-effect free, and does not mutate input. It validates stored normalized text using shared helpers rather than stripping/decoding a second time.

## Body rejection policy

| Code | Condition |
| --- | --- |
| MISSING_BODY | body is absent/null. |
| UNVERIFIED_BODY | body text exists but its publisher-body origin is missing/unsupported. Nonempty historical text is insufficient proof. |
| EMPTY_BODY | A body with verified origin is blank after normalized-whitespace validation. Raw markup-only bodies must already have been rejected by ingestion cleaning. |
| NAVIGATION_ONLY_BODY | Verified normalized body matches the supported whole-field navigation policy. |

Evaluate missing body, then provenance, then normalized text usability. Source lookup errors, malformed field types, and database/model/write failures are operational/input errors, not body rejection defaults.

Both specs share exactly four navigation phrases: Read more, Continue reading, Read full article, Read the full article. Match case-insensitively with normalized whitespace and only whitespace or `. , ; : ! ? … › » →` around/between complete phrases. Do not reject mixed substantive text, apply a minimum length, or silently extend this inventory.

## Durable candidate rejection

Add `REJECTED` to CandidateStatus and nullable `rejectionReason: String?` and `rejectedAt: DateTime?` on ArticleCandidate through a new forward migration after the 001 body-source migration. Existing rows retain their status/data with rejection fields null. A rejected candidate requires a supported reason and timestamp together. The database-owned service conditionally transitions only QUEUED/FAILED work to REJECTED, sets reason/time, and clears generated `summary` and `tldr` in the same write, using Prisma's database-null semantics for nullable JSON. Raw article content, metadata, bodySource, IDs, links, and relationships stay unchanged.

A failed transition is not an acknowledged rejection. If a conditional write finds no eligible row, reread its state: a known REJECTED row is already handled; completed/unrelated-stage rows are skipped without being overwritten; a missing row or read/write error fails visibly. Repeated domain rejection preserves the original reason/time and produces no model calls. The recovery producer never selects REJECTED.

## Successful processing and failure visibility

A ready result follows the existing metadata generation and persistence path, reaching EXTRACTED only after successful generation/output persistence. Ready results contain no rejection metadata. The new work does not redesign concurrent successful AI processing or enable replay of completed candidates.

Expected domain rejection completes only after its terminal state is durable and safe diagnostic context is emitted. Operational read/model/persistence errors propagate under the existing delivery/recovery policy. Rejection-write failures also get safe operator-log context and remain failed work. No result claims extraction success for rejected source data.
