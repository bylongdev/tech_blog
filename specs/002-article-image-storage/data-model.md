# Background Image Storage Data Model

## RawArticle

Reuse `id`, `createdAt`, and `imageUrl`. Discovery considers committed rows only. Set the first-activation cutoff between RSS cycles, after pre-enable article writes finish. Automatic eligibility compares `createdAt` to that fixed cutoff. The explicit request command uses article IDs and loads URLs from the selected records. Discovery and the request command create the same image identity.

## ArticleImage

| Field | Rule |
| --- | --- |
| `id` | Stable generated ID for the image row. |
| `rawArticleId`, `originalUrl` | Required. Foreign key to `RawArticle` and the original stored image URL. The pair is unique. |
| `status` | `PENDING`, `PROCESSING`, `STORED`, `FAILED`, or `REJECTED`. |
| `storageKey`, `mediaType`, `sizeBytes`, `storedAt` | Set together only after successful validation and file publication. The key is relative to the volume root. The detected media type identifies the file contents. |
| `attemptCount`, `nextAttemptAt` | Durable count of started attempts and the time pending work becomes eligible. |
| `claimToken`, `leaseExpiresAt` | Present for processing rows. A worker can finalize only with the current claim. |
| `lastErrorCode`, `createdAt`, `updatedAt` | Safe diagnostic code and state timestamps. Keep raw HTTP errors, credentials, and response contents out of diagnostics. |

Use an index for due work and an indexed article discovery order. The canonical file key is `articles/<rawArticleId>/<articleImageId>`. Generated IDs determine the path. Store the detected type separately from the extensionless key.

## State and failure recovery

- Register eligible work as `PENDING`. Claim a due row only if `nextAttemptAt` has arrived and the delivered attempt number equals `attemptCount + 1`. Atomically increment the attempt count when claiming. Ignore early or stale deliveries without consuming an attempt.
- A validated file becomes `STORED` after publication. Unsafe input, permanent HTTP failure, unsupported content, or an over-limit payload becomes `REJECTED`. A temporary failure returns to `PENDING` with the same fixed delay. After the initial attempt and two retries, it becomes `FAILED`.
- Recover an expired claim after restart. Before scheduling another download, check the canonical file. Adopt a valid file even if the last attempt exhausted the download budget. Report an invalid file as `REJECTED` with `invalid_canonical_file` and leave its storage reference unset. If the file is missing, discard the abandoned staging copy and apply the remaining budget.
- Serialize final publication and the state update under the row lock with the claim token. Stage validated bytes on the same volume and publish with a no-overwrite link. An invalid or incomplete staging file is never retrievable as a stored image.
- Repeated requests reuse existing rows. Terminal rows remain terminal. Consumers use the file key only for `STORED` rows.
