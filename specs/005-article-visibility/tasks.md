# Tasks: 005 Article Visibility

**Input** — [Specification](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [reader contract](contracts/reader-visibility.md), [admin contract](contracts/admin-visibility.md) and [quickstart](quickstart.md).

## Format: `[ID] [P?] [Story] Description`

[P] indicates independent work within a ready group. Story numbers match the specification. Both P1 stories precede P2.

## Path Conventions

Paths start at the repository root. Record redacted evidence separately from implementation. Use the existing manual and controlled verification workflow without introducing a test framework.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Confirm the dedicated codex/005-article-visibility branch before implementation, preserving existing changes. Check specs/005-article-visibility/spec.md against .specify/feature.json and record the baseline revision in specs/005-article-visibility/verification.md.
- [X] T002 Prepare isolated PostgreSQL and Redis from docker-compose.yml per specs/005-article-visibility/quickstart.md. Confirm mapped targets and unused application ports, disable live ingestion and AI, and capture historical candidate counts on a disposable 004 schema before applying 005.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 Update packages/database/prisma/schema.prisma and create packages/database/prisma/migrations/20261214020000_article_visibility/migration.sql per FR-002. “Add ArticleCandidate.approvedAt as nullable Prisma DateTime mapped to PostgreSQL timestamp(3), with no non-null default.” “A forward migration leaves all existing rows NULL.” Preserve unique rawArticleId, IDs, content, relationships, status and counters. No second approval flag.
- [X] T004 Validate packages/database/prisma/schema.prisma, run migration deploy and status on both fresh and populated disposable databases, then pnpm db:generate. Confirm historical and new candidates receive no approvals and record before/after comparisons in specs/005-article-visibility/verification.md.
- [X] T005 Add /.local-artifacts/005-visibility/ to .gitignore and .local-artifacts/005-visibility/ to .dockerignore. Create local tsx scripts under .local-artifacts/005-visibility/ named fixtures.ts (seed and restore), reader-visibility.ts (SC-001 and public SC-002), admin-visibility.ts (management SC-002, SC-003 and SC-005) and approval-invalidation.ts (SC-004 including rollback and stale ownership). Use quickstart scenarios and contracts, require explicit disposable targets, synthetic data and controlled responses, close clients and exit nonzero on failed assertions. Verify git check-ignore for all four. Keep the scripts local and record only redacted outcomes.
- [X] T006 Use .local-artifacts/005-visibility/fixtures.ts to prepare the reusable synthetic dataset described in specs/005-article-visibility/quickstart.md and document restoration steps in specs/005-article-visibility/verification.md. Include guest, USER and ADMIN sessions, 100 candidates with unique hidden markers and tied dates, plus one standalone RSS entry. Capture the zero-approval baseline and a restorable fixture with exactly 11 explicitly approved candidates. Keep credentials out of evidence.

**Checkpoint** — Both migration paths succeed, the generated client is current and fixtures can be restored between stories.

## Phase 3: User Story 1 - Browse verified articles (Priority: P1) 🎯 MVP

**Goal** — Only approved content reaches public clients, regardless of role or request parameters (FR-001, FR-002, FR-003).

**Independent test** — With no approvals expect zero cards. With 11 approvals expect pages of 10, 1 and 0, no hidden fields and equivalent responses for hidden and unknown IDs.

### Implementation for User Story 1

- [X] T007 [P] [US1] Add packages/database/src/services/article-visibility.service.ts using shared prisma. Preserve the v2 projection, require non-null approvedAt before createdAt DESC and id DESC ordering, skip and take 10, and apply that scope to any displayed total. Never issue an unrestricted fallback query.
- [X] T008 [P] [US1] Update apps/backend/src/routes/v2/articles/index.ts to normalize missing skip to zero, accept one decimal integer from 0 through 2147483647 and return 400 otherwise. Preserve the articles envelope, set no-store, and prevent headers, role or query flags from bypassing visibility. Keep direct public detail unavailable.
- [X] T009 [P] [US1] Update apps/frontend/app/page.tsx and apps/frontend/components/article-card.tsx to reset offset and cards on a new browse, request fresh pages, discard stale responses and append each ID once. Show no cards for empty results and surface refresh failures without replaying old results.
- [X] T010 [US1] After T007 and T008 delegate ArticleServiceV2.listArticles in apps/backend/src/services/article.service.ts to the scoped read with the validated offset. Remove the faulty omitted-offset conversion, preserve existing error propagation and keep management queries separate.
- [X] T011 [US1] After T009 and T010 run .local-artifacts/005-visibility/reader-visibility.ts and follow specs/005-article-visibility/contracts/reader-visibility.md for all three roles. Check SC-001 and the public part of SC-002, including stable tied ordering, complete nested payloads, changed headers, malformed offsets, unavailable links, database failure, load more and delayed category responses. Record results in specs/005-article-visibility/verification.md.

**Checkpoint** — Reader behavior can be demonstrated in isolation. Keep public rollout blocked pending write protection.

## Phase 4: User Story 3 - Keep verification tied to the current content (Priority: P1)

**Goal** — Prevent a changed version from inheriting approval while preserving approval for unchanged content (FR-002, FR-005).

**Independent test** — Compare committed content and approval before and after controlled writes on disposable claimable candidates. No frontend or approval endpoint is required.

### Implementation for User Story 3

- [X] T012 [P] [US3] In packages/database/src/services/summary-source.service.ts clear approvedAt in the generated and rejected assignments and shared EMPTY fragment for insufficient evidence, third format failure and input overflow. Use the same locked, token-, status-, count- and expiry-guarded mutation. Leave RELEASE, renewal, claim, recovery and format failures one and two unchanged.
- [X] T013 [P] [US3] Trace creation and duplicate handling in apps/workers/services/crud/save-articles.service.ts and skipped delivery in apps/workers/jobs/meta-data-extracting.job.ts. Confirm new candidates start unverified, duplicate upserts preserve existing content and approval, and no worker grants approval. Record the paths in specs/005-article-visibility/verification.md without changing already compliant behavior.
- [X] T014 [US3] Run .local-artifacts/005-visibility/approval-invalidation.ts to exercise every row in specs/005-article-visibility/data-model.md after T012 and T013. Use approved QUEUED or FAILED fixtures for guarded writes and EXTRACTED for redelivery. Cover rollback, contention, expired and losing ownership, restart, operational interruption and fresh approval in fixtures only. Record SC-004 in specs/005-article-visibility/verification.md including absence of any committed replacement with the old timestamp.

**Checkpoint** — Terminal changes invalidate approval atomically. Unchanged or discarded writes preserve the winner.

## Phase 5: User Story 2 - Inspect all article candidates as an administrator (Priority: P2)

**Goal** — Administrators can inspect all candidates with matching read-only verification labels (FR-002, FR-004, FR-006).

**Independent test** — Restore the 100-candidate fixture. ADMIN can inspect 100 records with 11 Verified and 89 Unverified in each view. Guest and USER access is denied.

### Implementation for User Story 2

- [X] T015 [P] [US2] Declare @techblog/shared as workspace:* in apps/backend/package.json and apps/frontend/package.json, update pnpm-lock.yaml with pnpm and verify pnpm install --frozen-lockfile. Define the required read-only isVerified boolean in packages/shared/DTO/article-verification.dto.ts and export it from packages/shared/index.ts for both management responses. Keep processing status separate and exclude approval timestamps and mutation fields.
- [X] T016 [P] [US2] Add candidate list and detail reads to packages/database/src/services/article-visibility.service.ts after T007. Preserve existing management projections for all statuses, select approvedAt internally and use candidate IDs only. Exclude standalone RSS entries and retain missing-candidate handling.
- [X] T017 [US2] After T015 and T016 wire both reads in apps/backend/src/services/article.service.ts using one mapping from timestamp presence to isVerified. In apps/backend/src/routes/v1/articles/index.ts preserve articles and article envelopes, 404 and no-store responses. Preserve ADMIN checks in apps/backend/src/routes/index.ts, monthly counts and delete behavior.
- [X] T018 [P] [US2] After T015 carry isVerified through apps/frontend/app/admin/dashboard/articles/article-table/get-data.tsx and render a separate Verified or Unverified text column in apps/frontend/app/admin/dashboard/articles/article-table/columns.tsx. Preserve session forwarding, use no-store and handle missing generated fields without inventing verification on load errors.
- [X] T019 [P] [US2] After T015 propagate the same field in apps/frontend/app/admin/dashboard/articles/[id]/get-article.tsx and display the read-only label beside processing status in apps/frontend/app/admin/dashboard/articles/[id]/article-details.tsx. Preserve cookies and fresh reads. Support incomplete candidates without adding approval controls or filters.
- [X] T020 [US2] After T017–T019 run .local-artifacts/005-visibility/admin-visibility.ts and verify specs/005-article-visibility/contracts/admin-visibility.md on both operations and screens. Check guest 401, USER 403, ADMIN access, standalone RSS 404, all 100 list/detail label pairs, equal-status opposite approvals and unchanged approval after inspection. Record SC-002, SC-003 and SC-005 in specs/005-article-visibility/verification.md.

**Checkpoint** — All management labels agree and no administrator privilege carries into public browsing.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T021 Run specs/005-article-visibility/quickstart.md end to end. Refresh both views after each invalidation, skipped write and simulated reapproval, including an ADMIN browsing publicly. Run Prisma checks, pnpm be:typecheck, focused worker type check, frontend lint/build and git diff --check. Record SC-001 through SC-005 outcomes and outstanding failures in specs/005-article-visibility/verification.md.
- [X] T022 Document the visibility change and safe rollout in README.md per specs/005-article-visibility/plan.md. Keep readers isolated through migration, upgrade all writers and readers before approvals, deploy compatible admin reads before UI, clear stale caches and confirm an empty unapproved feed. Document rollback isolation and stop only the disposable resources from T002 after verification.

## Dependencies & Execution Order

### Phase Dependencies

T001 → T002 → T003 → T004 → T005 → T006 unlocks story work. Complete T011, T014 and T020 before T021 → T022.

### User Story Dependencies

Default order is US1 → US3 → US2. US3 can start independently after the foundation. US2 reuses the US1 read service, so complete T007 before T016 and T010 before T017. Its fixture verification does not require a running worker.

### Within Each User Story

Use the contract and independent test above as the acceptance boundary. Serialize writes to verification.md and restore the appropriate fixture before switching scenarios. Keep any new automated checks separately reviewable.

### Parallel Opportunities

| Story | Parallel example | Join |
| --- | --- | --- |
| US1 | T007 database, T008 route and T009 homepage | T010 joins database and route, then T011 includes UI |
| US3 | T012 guarded mutation and T013 ingestion audit | T014 |
| US2 | T015 shared field and T016 projections, then T018 list and T019 detail alongside T017 integration once prerequisites pass | T020 |

## Implementation Strategy

### MVP First (User Story 1 Only)

Demonstrate T001–T011 with synthetic approvals. This validates the read boundary only.

### Incremental Delivery

Verify US3 before accepting approval on mutable content. Add US2 for complete management inspection. Release 005 only after the final checks pass.

### Parallel Team Strategy

Separate public reads and guarded writes after T006. Coordinate shared database service edits and use isolated fixture sets for concurrent runs.

## Notes

No approval workflow, quality scoring, new public detail route, live AI call or production data modification belongs to these tasks.

## Phase 7: Convergence

- [X] T023 [MEDIUM] [F1] Verify preservation across skipped and stale operations in .local-artifacts/005-visibility/approval-invalidation.ts per US3/AC3, FR-005 and T014 (partial). Snapshot the approved EXTRACTED candidate before duplicate delivery and compare its content and approvedAt immediately afterward, before fixture resets. Compare the winning version before and after a late losing write. Resume an interrupted case in a fresh process against the same disposable database and verify persisted state before continuing. Record redacted evidence in specs/005-article-visibility/verification.md.
- [X] T024 [MEDIUM] [F2] Complete transition checks per SC-004, SC-005 and T021 (partial) using .local-artifacts/005-visibility/approval-invalidation.ts and specs/005-article-visibility/quickstart.md. Exercise a candidate initially on page two, check fresh first and subsequent public pages including ADMIN public browsing, and refresh the homepage, management list and detail after invalidation, a skipped write and fixture reapproval. Verify expected IDs and both labels against the committed version without requiring live removal from an open page. Record results in specs/005-article-visibility/verification.md.
