# Worker contract

## Saved-pair check

Accept only candidate identity, generation eligibility and the stored summary and tldr. No provider configuration or external calls. Check in this order and return the first violation.

1. summary is a nonblank string.
2. tldr is an object with exactly headline, context and points. headline is nonblank text. context must be a string and may be blank.
3. points is an array of zero through three entries. In order, each is an object with exactly label and detail, both nonblank strings.

Nonblank requires a non-whitespace character. Reject nulls and coercion. Ignore language, accuracy, duplication, metadata and source availability. Never normalize the saved pair. For unexpected keys report the enclosing object path.

## Proposed operator commands

- `pnpm wk:schema:request --candidate-id <id>` requests one check. Reject empty, multiple or unknown arguments. Reuse active work. An explicit request can rerun an exhausted error. Restart only the failed stage on explicit retry. Apply the same registration limit for historical requests.
- `pnpm wk:schema:status --candidate-id <id>` lists one latest result per version and identifies the current one. Read-only, including historical versions. Both commands emit structured JSON with candidateId, checkId, rulesVersion, current, state, attempts, fieldPath and reasonCode. Use null for unavailable fields. Check IDs distinguish versions without printing pair hashes. Expose registration failures even before a check exists with stage REGISTRATION, state ERROR, registration attempts and null checkId. Distinguish stage VALIDATION for check rows.
- Exit zero for a successfully handled request or lookup including INVALID and SKIPPED. Exit nonzero for argument errors, missing candidate or operational request failure. Expose unfinished states separately from terminal decisions. Close connections on every exit.

| Outcome | Example safe diagnostic |
| --- | --- |
| VALID | No reason or path |
| INVALID | tldr.points[1].detail with BLANK. Other codes include MISSING, WRONG_TYPE, UNEXPECTED_FIELD and TOO_MANY |
| SKIPPED | NO_GENERATION or SUPERSEDED |
| ERROR | READ_FAILED, WRITE_FAILED or RETRIES_EXHAUSTED |

Log bounded IDs, stage, attempt and code only. Prohibit raw exceptions, text, arbitrary field names and credentials. For unresolved persistence outages report a safe failure and recover from durable state.

## Integration

A dependent worker requests the current pair by candidate ID. Return the exact VALID snapshot and check ID or a blocked reason without content. Never fall back to older versions. Independent jobs continue. No changes to 005 queries.

Start schema recovery once in either listener mode without requiring AI credentials. Keep extraction and embedding settings unchanged. On shutdown stop scheduling and await active work. Leave the old article-quality queue paused. Prevent generation from scheduling quality work, suppress legacy listener startup and recovery, and reject legacy request and benchmark evaluate commands before provider access. Historical records, offline reports and pending work remain intact.
