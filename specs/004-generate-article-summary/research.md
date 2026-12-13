# 004 design decisions

| Decision | Rationale | Alternative considered |
| --- | --- | --- |
| Keep one extraction request with two explicit outcomes | The existing agent already sends one body. A tagged result distinguishes insufficient evidence from malformed output without guessing from empty text. | Separate agents repeat the body and create independent retry paths. |
| Share category and class lists across prompt, schema and runtime checks | The current prompt lists allowed values but the schema accepts arbitrary strings. The client casts the parsed object and the shared DTO permits missing keys. | Relying on the provider alone leaves the application unable to detect contract drift. |
| Use a new terminal candidate status and dedicated fields | Migration 20261208020000 reserves rejection fields for the four 003 reasons. Existing recovery selects only QUEUED and FAILED. | Reusing FAILED would trigger recovery. Overloading REJECTED would change 003 semantics. |
| Commit the bundle and status in one conditional update | The current updateCandidate and updateStatus calls can leave partial output. PostgreSQL serializes updates with the existing recovery row lock. | Holding that lock over generation would block work during network delays. |
| Defer editorial review | Only contract failures consume format retries. | Quality-based retries would add calls outside the agreed budget. |

## Integration findings

The producer currently sets FAILED on candidate upsert. Preserve existing candidate state on conflict and require locked eligibility before publication. The legacy queue field rawArticleId identifies the candidate. Retain that convention for compatibility.

Count committed format violations rather than reserving calls in advance. A worker can crash before receiving a response. Counting that as invalid output would falsely exhaust the budget. Recovery may add transport cost. Explicit input-length errors stop automatic processing because resending unchanged input cannot resolve them. Compare names using trimmed lowercase keys while retaining publisher casing. Public visibility belongs to [005](../005-article-visibility/spec.md).

Use a renewable claim and check its token and expiry in each database mutation. An advisory lock on a separate connection can disappear while inference continues. The persistent token lets the shared Prisma client reject late writes even when the successor has the same status and count. A 120-second lease with 30-second renewal follows the existing image claim duration and tolerates several renewal intervals.

The proposed nested result schema requires a provider compatibility check on the existing model. If rejected, use a required status plus nullable bundle and reason with exclusive combinations enforced locally. Choose one schema before rollout. Never retry with another schema within an attempt.
