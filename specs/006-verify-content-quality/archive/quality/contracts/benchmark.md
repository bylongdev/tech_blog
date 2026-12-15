# Acceptance benchmark

## Inputs

Use exactly 40 distinct authorized or synthetic pairs with frozen human labels. Include 20 PASSED, 10 NEEDS_REVIEW and 10 FAILED, multiple source languages, article types and lengths, correct short pairs, near-threshold judgments and at least 20 individually annotated inserted factual defects distributed across FAILED pairs. Include defects in both formats. Exclude calibration sources and variants from acceptance. Keep private material and human review files outside version control.

- cases.jsonl — unique caseId, source identity, title, link, verified body origin and body, summary, complete TL;DR, a sourceLanguage language tag and an articleType from the existing article classes. The language and article type are private benchmark metadata.
- labels.jsonl — same caseId, human outcome, borderline boolean and defects with globally unique defectId, field, erroneous claim and supporting source location or absence explanation. Use summary, tldr, tldr.headline, tldr.context or tldr.points.<index>.<label or detail> for the field.
- calibration.jsonl — mandatory private manifest with one sourceId and bodyHash per calibration source. Use the same stable sourceId as cases.jsonl and SHA-256 of the verified UTF-8 body with normalized whitespace. Reject missing, empty or malformed manifests and any matching sourceId or bodyHash before evaluation, including rewritten summaries. Derive case hashes locally.
- matches.jsonl — one human decision per (caseId, defectId) after inference, with decision and findingIndex fields. MATCHED requires a valid zero-based finding index for that case identifying the same claim and error. MISSED requires a null index. Missing decisions remain unreviewed. Reject duplicate, conflicting or unknown keys.
- reasons.jsonl — one human review per caseId predicted NEEDS_REVIEW or FAILED, bound to the frozen result by the resultHash emitted by evaluate. Set actionable to true only if all required explanations identify the affected field, specific problem and supporting evidence or explicit lack of support. False fails SC-004. Missing reviews block certification. Reject duplicate or unexpected keys.

Freeze calibration manifest, input and label digests, model identifier and rubric before scoring. The first evaluate freezes these identities in the private .quality-run directory. Before each evaluate or resume, validate frozen identities, calibration isolation, completeness and uniqueness before any paid run. Expose only case content to the evaluator. Reuse the production scoring path in isolation with no writes to publisher or publication data. Save blinded results locally by case and frozen run identity. Resume missing work without cherry-picking completed results. Adjudication and reporting never call AI.

## Report

| Gate | Numerator / denominator | Pass condition |
| --- | --- | --- |
| SC-001 | Unique correctly identified inserted defects / annotated defects | At least 95%, including at least 19 of 20 |
| SC-002 | Human non-pass pairs given PASSED / 20 | At most one |
| SC-003 | Exact three-way matches / 40 | At least 34 |
| SC-004 | Structurally valid non-pass results confirmed actionable by humans / all completed non-pass results | 100% |
| SC-005, SC-006 | Erroneous passes or partial decisions on faults, regeneration calls and approval changes | Zero in controlled fault and replay checks |

Report raw counts, percentages, disagreement case IDs and operational failures separately. Compare exact ratios before display rounding. Missing outcomes count as disagreements. Missing labels, incomplete adjudication, missing decisions, invalid distributions, empty denominators or changed frozen inputs block certification. A valid run below target fails acceptance. Keep the model advisory even when all gates pass.
