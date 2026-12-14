# Administrator article inspection

| Request | Authenticated ADMIN result |
| --- | --- |
| GET /api/v1/articles | 200 with articles containing every candidate regardless of processing status or approval |
| GET /api/v1/articles/:id | 200 with article for that candidate ID, 404 if absent, including a standalone RSS ID with no matching candidate |

Preserve existing payload fields and add required boolean isVerified to each list item and detail object. Compute it from the same non-null approvedAt rule and omit the timestamp. No RawArticle-only records. Keep processing status independent. Administrative counts outside the article collection keep their current meaning.

Both operations require the existing v1 session and ADMIN checks. Return 401 for guests and 403 for ordinary accounts before reading candidate details. Neither response includes candidate fields. Do not cache authenticated results across requests. Inspection never changes approval.

## /admin/dashboard/articles and /admin/dashboard/articles/[id]

Forward session cookies through both existing server loaders. Render Verified for true and Unverified for false in a visible table column and the detail header. Keep processing status separately readable and use text even when color is present. Missing generated fields must not prevent inspection. Handle failed loads through existing error handling without displaying an invented approval. No verification filters or approval actions. Public browsing remains subject to the [reader contract](reader-visibility.md).
