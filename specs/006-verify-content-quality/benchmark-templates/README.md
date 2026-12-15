# T031 benchmark templates

These files use fictional products and reserved example domains. They illustrate four cases and the five file formats. Copy the templates to a private directory outside the repository before adding real benchmark material.

## Before evaluation

- Expand `cases.jsonl` and `labels.jsonl` to exactly 40 distinct cases, with 20 PASSED, 10 NEEDS_REVIEW and 10 FAILED. Keep one label per case ID. Include both short and longer sources, multiple languages and article types, a short passing case, and a borderline judgment.
- Label the cases before seeing model results. The French maintenance example illustrates a borderline NEEDS_REVIEW judgment. Its TL;DR gives the weekday but omits the effective date and the UTC maintenance window. The FAILED examples show invented test scope, an incorrect percentage, and an invented regional impact. Annotate at least 20 inserted factual defects across both formats and at least two FAILED cases.
- Replace the sample in `calibration.jsonl` with fingerprints of the sources actually used for calibration. Keep each calibration source and its variants out of the acceptance cases. The sample hash uses this exact normalized synthetic body, without a trailing newline: “Beacon Cache published a guide to comparing warm and cold cache measurements in a staging environment.”

## After evaluation

- Replace the rows in `matches.jsonl` with one human decision per annotated defect. The mock example assumes Copper finding 0 identifies the lab-versus-production error but no finding identifies the percentage error. It also assumes Kite finding 0 identifies the Frankfurt error. Finding indexes are zero-based and scoped to each case.
- Replace every row in `reasons.jsonl` with a review for each actual model-predicted NEEDS_REVIEW or FAILED case. The repeated-digit hashes are placeholders. Copy the actual `resultHash` values emitted by the evaluator. For example, a finding that only says “add detail” without naming the missing timing information would lead to `actionable: false` for the maintenance case.

See the [benchmark contract](../contracts/benchmark.md) for exact file and acceptance requirements.
