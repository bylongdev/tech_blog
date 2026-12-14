# Public article visibility

## GET /api/v2/articles

- All callers, including administrators, receive the same visibility policy. Apply approvedAt IS NOT NULL before ordering by createdAt DESC then id DESC, offset and limit 10. Any future total must use the same scope.
- Omitted skip means zero. Accept one nonnegative decimal integer within the supported signed 32-bit offset range. Reject empty, negative, fractional, repeated or out-of-range values with 400. No category, header or query can disable verification.
- Return 200 with the existing JSON object containing articles. Keep the existing public projection for eligible articles. No new total, timestamp or verification field. No hidden IDs, titles, links, summaries, article content or nested source details. An empty or exhausted page returns {"articles":[]}.
- Keep public detail unavailable. A hidden ID and an unknown ID must produce equivalent unavailable responses without record data. Any future public lookup must enforce the same scope. External publisher sites are outside this boundary.
- Database errors follow normal error handling. Never retry without the condition or substitute a successful empty page for an error. Prevent stale response reuse with no-store.

## Homepage

Render public results only. New first-page or category requests reset the offset and collection. Ignore superseded requests, append subsequent pages once per ID and show no cards on an empty collection. Never fall back to admin data or replay a previous collection after a failed refresh. A fresh browse after invalidation excludes the affected candidate. No live push or new category filtering behavior is required.
