# Combined generation data model

RawArticle keeps its existing optional one-to-one ArticleCandidate relationship. Source summary, content, bodySource, attribution, image references, embedding and grouping data stay unchanged.

## Forward migration

Extend CandidateStatus with NOT_SUMMARIZABLE. Add nullable ArticleCandidate fields notSummarizableReason (text) and notSummarizableAt (timestamp with millisecond precision). Preserve ArticleCandidate_rejection_outcome_check and historical rows. Compare status as text in the new check to avoid referencing a newly added enum literal before commit.

Require both new fields to be SQL NULL for every other state. For NOT_SUMMARIZABLE require a non-null reason equal to INSUFFICIENT_INFORMATION, non-null time, all six generated scalar/JSON fields below SQL NULL and both named lists present and empty. Use explicit null checks so SQL unknown cannot pass for a missing required value. No backfill or retroactive constraint on historical EXTRACTED data.

## Confirmed format failures

In the same forward migration add CandidateStatus FORMAT_FAILED and INPUT_TOO_LONG. Add formatFailureCount (required integer, default 0, range 0–3). Enforce (status::text = 'FORMAT_FAILED') = (formatFailureCount = 3). Existing rows start at zero. Both new terminal states keep the 003 rejection and insufficiency fields null.

Add nullable generationToken (text) and generationExpiresAt (timestamp with millisecond precision) together in the forward migration. Both start null. Require both absent or both present on an eligible candidate only. Use the shared Prisma client. Acquire with one conditional update on QUEUED or FAILED and absent or expired ownership, issuing a fresh random UUID and a database-clock expiry 120 seconds ahead. Renew every 30 seconds and before each call only for the matching unexpired token. Skip live competitors. Stop on failed or uncertain renewal, discard late responses and never resume the old claim after reconnection. Recovery can reclaim expired work.

For every result, rejection, terminal error or format increment, require the matching unexpired token in the same write as ID, eligible status and expected count. Evaluate expiry against the database clock under the row lock. Clear both ownership fields on terminal writes. Keep ownership across format retries. Stop renewal in finally and release only the matching live claim on exit. If disconnected, allow expiry. Never hold a transaction over the model call.

Increment only after validating an actual malformed response. Guard all outcome writes by candidate ID, eligible status and expected prior count. At zero or one, commit the increment before the next call. At two, set count three and FORMAT_FAILED in the same update, then throw a safe error. For explicit input length rejection set INPUT_TOO_LONG without changing the count and raise a safe error. Clear generated fields for either terminal error as for insufficiency. Preserve prior counts on success, rejection and insufficiency.

On failed or uncertain writes stop the loop and propagate an operational error. Recovery reloads committed state. Never replay a stale increment or reset the count. An unrecorded response may cost another request. A crash alone cannot cause FORMAT_FAILED.

## State transitions

Only QUEUED or FAILED candidates may finalize. Each operation uses a single conditional update by candidate ID and eligible status.

| Outcome | Status | Stored values |
| --- | --- | --- |
| Complete | EXTRACTED | Map category, subCategory, class, event, entities, products, summary and structured tldr directly from validated output. Both terminal reason/time pairs stay null. |
| Insufficient evidence | NOT_SUMMARIZABLE | Set reason and current time. Clear category, subCategory, class, event, summary and tldr (Prisma.DbNull). Set entities and products to empty lists. Keep rejection fields null. |
| Invalid input | REJECTED | Preserve 003 reason/time and summary clearing rules. |
| Format exhaustion or oversized input | FORMAT_FAILED or INPUT_TOO_LONG | Persist terminal error as above and exclude from recovery. |
| Operational failure | No successful transition | Propagate failure. Existing eligible work can recover. |

If zero rows change, reload. Treat an expired or replaced claim as lost ownership and stop without further writes or retries. Preserve a competing completed, advanced or terminal state without claiming this attempt saved it. Missing rows, inconsistent outcomes and unexplained eligible misses fail visibly. A failed write cannot create a partial new result. A late attempt cannot replace a winner.

Keep eligibility checks under the 003 row lock during publication. Never hold that lock during inference. Retain the original terminal timestamp across repeats.
