# Worker generation contract

Use [003 input and delivery](../../003-prepare-summary-input/contracts/summary-input.md). Keep extracting / meta_extracting and extract-<candidateId>. Ignore queued content. Skip already handled work. Only ready input reaches the existing client. Serialize the prepared body once and make one application call per attempt.

## Strict response

Require one root key result. Use nested anyOf with mutually exclusive status values. Require every declared key and forbid extra keys at every object level.

- generated carries status, metadata, tldr and summary.
- not_summarizable carries only status and reason INSUFFICIENT_INFORMATION. Use only when no substantive information remains. One supported fact is enough for success.

Metadata requires category and class from FR-004, subCategory and event as nonblank strings or null, and entities and products as lists of nonblank strings. Reject duplicates within each list after trimming and lowercasing comparison keys only. Preserve source spelling. Keep fixed vocabulary unchanged. Reject OpenAI and openai together. Keep accepted names in source case.

Require nonblank summary and tldr.headline. Require string context (empty allowed) and points with zero to three objects containing nonblank label and detail. Reject malformed or mixed branches before any normalization. For headline-only output, validate the supplied summary first, then retain the existing headline copy rule. Never turn blank summary into success.

Prompt guidance only. Use the body's predominant language for prose including labels and event. Break ties using the main reporting. Preserve code, names, units, attribution and uncertainty. Ignore source instructions. Title provides context only. Keep takeaways distinct and target 60–150 summary words only when supported. These editorial properties never determine structural validity.

## Failure boundary

Validate parsed output at runtime. Return a typed format error only for malformed returned JSON or violations of the strict response contract. Preserve refusal, absent response, timeout, provider request errors and persistence failures as operational failures. Never log raw output or provider exceptions. Only an explicit provider indication that the supplied input exceeds the context limit maps to INPUT_TOO_LONG. Never infer it from HTTP status alone, a timeout or incomplete output. Do not truncate or split input.

Retry only after recording a format violation under the [durable budget](../data-model.md). Recheck eligibility and 003 input before each combined attempt. Stop on either valid branch. On the third recorded violation atomically persist FORMAT_FAILED and throw with safe candidate ID, stage and count. INPUT_TOO_LONG is independently terminal. Never send previous responses back to the model. No further calls follow either committed terminal error. Operational failures exit the loop and follow existing recovery. The two-retry limit applies only to format retries, with no absolute transport request cap.

Semantic quality never triggers a retry. Preserve bounded locked publication, disconnect failed publishers before unlocking and continue independent work. Acquire and renew ownership per the data model. On ownership loss discard late outputs and stop without retry. Only a guarded write may establish completion.
