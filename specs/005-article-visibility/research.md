# Article visibility research

## 1. What proves approval?

- Decision — Use a nullable candidate approval timestamp. Absence means unverified for every historical and new record.
- Rationale — The 004 handoff requires explicit approval of the current version. The existing processing status tracks work and can advance independently.
- Alternatives considered — Inferring approval from EXTRACTED would publish old results. A second stored boolean could disagree with the timestamp. A review history belongs to a later approval workflow.

## 2. Where does visibility apply?

- Decision — Keep separate public and management queries behind the existing ArticleServiceV2 and ArticleService boundaries. Scope public reads before paging. Use deterministic ordering and default missing skip to zero.
- Rationale — The existing public query lacks an approval condition and 0 || Number(undefined) produces NaN. Filtering after retrieval exposes hidden data or leaves gaps. Management already reads candidates by candidate ID.
- Alternatives considered — A role switch on the public endpoint would breach US2. Starting from RawArticle would include standalone RSS entries. Preserve existing response envelopes without a new count query.

## 3. Which writes invalidate approval?

- Decision — Extend the guarded mutation in SummarySourceService. Clear approval on successful replacement, rejection and all content-clearing terminal paths, including input overflow.
- Rationale — The EMPTY fragment clears the summary and TL;DR on overflow as well as insufficient evidence and format exhaustion. RELEASE is also used during cleanup. The existing candidate upsert has an empty update.
- Alternatives considered — Clearing on claim loses valid approval on interrupted attempts. A second write could expose new content under old approval. No additional queue or generation call is needed.

## 4. How do views stay consistent?

- Decision — Map approval to one read-only boolean for both admin projections. Use fresh reads and distinct text labels. Reset the public collection on a new browse and discard obsolete responses.
- Rationale — The list maps selected fields, detail has its own loader, and ArticleCard currently appends every response. A changed filter can retain prior cards or repeated entries.
- Alternatives considered — Inferring from processing status mislabels candidates. UI-only hiding exposes payloads. Real-time recall of already delivered data is outside the next-view guarantee.

## 5. How can we verify safely?

- Decision — Exercise isolated synthetic fixtures, existing role checks and controlled worker transitions. Require all public readers and writers upgraded before enabling public traffic and future approvals.
- Rationale — The old public query reads every candidate. Old workers could retain approval on replacement. Completed candidates normally skip processing, so guarded write tests need claimable fixtures.
- Alternatives considered — Live feed ingestion is nondeterministic. A production approval endpoint solely for testing would expand the feature.

All design questions are resolved for the scope of 005.
