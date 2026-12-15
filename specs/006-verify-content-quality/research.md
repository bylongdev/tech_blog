# Decisions for schema validation

## Pair rules (FR-001–004)

- Decision — Extract a pure diagnostic check from isUsableGeneratedPair in apps/workers/agents/extracting/generation-result.validator.ts. Keep its existing boolean wrapper and regression fixtures. Both 004 and 006 delegate to the same rules.
- Rationale — The full 004 response validator requires metadata and normalizes headline-only output. Replaying it would change the meaning of a saved-pair check.
- Alternatives considered — Separate schemas can drift. A model adds cost and variability to exact structural rules.

## Recovery and identity (FR-005–006)

- Decision — Mark winning generation writes for schema registration with a new independent flag. Immediately register after commit and recover marked rows through bounded sweeps. Persist a unique result per candidate and canonical pair digest. Run the small pure check locally from durable work. Use durable per-stage limits to prevent unbounded registration loops. Reuse matching completed decisions when a pair returns, with explicit recovery for ERROR.
- Rationale — The existing quality flag belongs to paused AI work. A dedicated marker survives a failed handoff without rolling back content. Identical pairs share a result even if metadata changes.
- Alternatives considered — Reusing quality leases couples two retry policies. A second Redis delivery path adds failure modes to a local check. Timestamp scans would include historical candidates.

## Cutover and consumption (FR-007–009)

- Decision — Pause the legacy queue globally, disable dispatch, recovery and live evaluation commands, and preserve all old work. Provide one guarded read for dependent workers.
- Rationale — The existing listener and generation service can independently restart scoring. No active consumer of the saved pair outside legacy quality was found. Publisher RSS summaries and 005 visibility have separate roles.
- Alternatives considered — Disabling all AI would also disable 004. Gating reader or admin queries would change 005. Purging waiting jobs would prevent later review.
