# 005 Reader visibility

GET /api/v2/articles returns the existing articles array. Restrict the database query to candidates with a non-null approvedAt before ordering, offset and limit. Use descending creation time and ID as a stable tie breaker. Default omitted skip to zero. No query or header may bypass approval.

Exclude the entire unapproved record including nested publisher fields. An empty approved set returns HTTP 200 with an empty articles array. Database failures follow normal error handling. Apply this rule to every caller of the public list.

There is no public article detail route in 004. Keep direct requests unavailable. Any future reader lookup must apply the same approval predicate and treat hidden IDs as unknown. The original publisher website remains outside this access rule.

Keep the existing authenticated ADMIN restriction on v1 management routes. Administrative inspection never grants approval. No approval endpoint or automatic approval is introduced.
