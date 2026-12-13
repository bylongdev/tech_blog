# Feature Specification: Generate Article Metadata, TL;DR, and Summary Together

**Feature Branch**: `codex/004-generate-article-summary`

**Created**: 2026-12-14

**Status**: Draft — specification reviewed; implementation and runtime verification have not started.

**Input**: Keep one shared AI call for metadata, TL;DR, and summary to avoid sending the same body to separate generators. Use the existing extraction flow. Generate text in the original article's language. If a body passes 003 but lacks substantive facts to summarize, record a terminal not-summarizable outcome, never empty success, without automatic AI retries.

## Clarifications

### Session 2026-12-14

- Q: Which feature controls reader access? → A: [005](../005-article-visibility/spec.md) hides entire unapproved articles. Approval decisions and quality review are separate later work.
- Q: When may generation retry? → A: Retry malformed output at most twice after the initial call. Raise an error after the third invalid response. Never retry for editorial quality.
- Q: What determines output acceptance in 004? → A: Validate format and schema. Keep editorial instructions in the prompt and defer content quality assessment to a later feature.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Generate one complete article result (Priority: P1)

As the project owner, I want one generation operation to produce article metadata, a scannable TL;DR, and a detailed summary from the same verified source so that these outputs are consistent without sending the body to separate generators.

**Why this priority**: This is the useful generation outcome of Phase 2. The existing flow already combines these outputs; 004 clarifies and verifies its contract rather than introducing a separate engine.

**Independent Test**: Capture one combined request, validate the response shape and compare the stored fields with the validated result for the same article.

**Acceptance Scenarios**:

1. **Given** an eligible article with ready input from 003, **When** generation succeeds, **Then** one shared request supplies its original title/link, verified body origin, and body once and returns metadata, TL;DR, and summary together, without a second summarization or repair request in that processing attempt.
2. **Given** a controlled complete response, **When** validation succeeds, **Then** the stored result contains the expected metadata, headline, context, points and summary. Verify the request includes original-language guidance.
3. **Given** a valid headline-only response with nonblank summary, empty context and no points, **When** persisted, **Then** summary equals headline. No minimum source length applies.
4. **Given** an article whose subject and named technologies can be determined, **When** metadata is returned, **Then** every contracted field is present, category/class use allowed values, named items are unique, and unavailable optional values are explicit rather than omitted. A tutorial with no discrete main event may have no event.
5. **Given** numeric claims, code and an overstated title, **When** preparing the request, **Then** preserve the normalized body verbatim and instruct the model to rely on body evidence and preserve qualifications.

---

### User Story 2 - Distinguish unusable output from a successful summary (Priority: P2)

As the project owner, I want malformed results and articles with nothing substantive to summarize to have explicit outcomes so that empty text or invented facts cannot conceal unsuccessful generation.

**Why this priority**: Valid source provenance does not guarantee useful evidence or a usable response. Distinguishing these outcomes prevents false completion and unnecessary repeat calls.

**Independent Test**: Supply a ready body containing only non-substantive slogans/instructions and controlled malformed, blank, incomplete, and refused model responses. Inspect saved outcomes, unchanged raw data, absence of partial successful output, and repeat/recovery call counts.

**Acceptance Scenarios**:

1. **Given** a body passes 003 but contains no substantive facts beyond slogans/instructions, **When** the combined operation returns a valid not-summarizable result, **Then** the system durably records a terminal outcome with a safe reason/time, creates no successful metadata/summary bundle, clears partial generated fields from earlier failed attempts, and preserves publisher data. The initial request is permitted because this is not a 003 body rejection.
2. **Given** a saved not-summarizable outcome, **When** delivery repeats or automatic recovery runs, **Then** no new generation call or automatic requeue occurs and the original terminal reason/time remain unchanged.
3. **Given** malformed JSON or a response violating the structural contract, **When** a retry yields a valid outcome, **Then** stop immediately and process only that outcome. After three invalid responses, persist exhaustion and raise an error. Repeated delivery and recovery cannot restart the budget.
4. **Given** the model refuses, returns no usable response, or encounters a provider error, **When** processing finishes, **Then** this remains a visible processing failure rather than not-summarizable or body-rejected input. Valid structure alone never proves factual accuracy or display approval.
5. **Given** embedded instructions in publisher text, **When** assembling the request, **Then** keep that text in article data and include trusted instructions to ignore embedded commands. Verify handling of both controlled outcome branches.
6. **Given** a structurally valid bundle with weak wording or unsupported claims, **When** generation completes, **Then** no quality retry or approval occurs. Defer quality decisions to later review.
7. **Given** the provider explicitly rejects the article because it exceeds the input limit, **When** handling that error, **Then** record INPUT_TOO_LONG, raise a safe error and stop automatic retries without truncating the article.

---

### User Story 3 - Keep completion reliable across deliveries and failures (Priority: P3)

As the project owner, I want complete results saved against the correct article and safe under repeat delivery/recovery so that failures do not corrupt other work.

**Why this priority**: Useful generation must survive operational failures without false completion, terminal-state resurrection, or damage to independent articles.

**Independent Test**: Exercise save failures, repeated completed/not-summarizable work, competing terminal transitions, recovery, and an independent valid article using controlled responses and isolated stored fixtures. Inspect outcomes and safe diagnostic context.

**Acceptance Scenarios**:

1. **Given** a valid generated bundle, **When** saving succeeds, **Then** every generated field and successful completion are recorded together against the correct article. Failure during that operation leaves neither a newly partial bundle nor false completion, and raw publisher data remains unchanged.
2. **Given** source retrieval, generation, result persistence, or not-summarizable persistence fails, **When** the error is handled, **Then** the failure stays visible with safe article/candidate/stage context. Failed terminal persistence is not acknowledged as a handled domain outcome, and an independent valid article can finish.
3. **Given** completed, body-rejected, or not-summarizable work, **When** a repeat delivery, stale result, or delayed recovery acts on it, **Then** the terminal result is not overwritten/resurrected and no recovery handoff is published after that terminal transition. Sequential completed/terminal repeats make no new generation calls; exactly-once billing across concurrent in-flight requests is not promised.
4. **Given** input fails 003's body gate, **When** processing receives it, **Then** 003's rejection reason, output-clearing, retention, and recovery guarantees remain intact and there are zero generation requests. It is not relabeled not-summarizable.
5. **Given** AI is disabled for RSS-only operation, **When** ingestion runs without AI credentials, **Then** standardized articles can still be stored without starting generation. Feature 004 does not newly publish its results or treat generated completion as display approval.
6. **Given** worker A loses ownership during generation and B takes over at the same status and failure count, **When** A returns before or after B saves, **Then** A cannot change results, counters or ownership, retry or report a saved result. B can finish.

### Edge Cases

- A verified body may be a short excerpt. Summarize supplied evidence without claiming to have read the full publisher page.
- A useful short body can produce empty context, no points, and identical headline/summary. Empty headline or summary is never a successful bundle.
- Tutorials/opinions may have useful information but no discrete event; absence must not force an invented event.
- The following language and writing rules guide the prompt. Only structural constraints determine output acceptance. Mixed-language bodies use their predominant natural language for generated prose. If no language predominates, use the language of the main substantive reporting, not the URL. Keep proper names and code in their source forms.
- Context adds essential background; points add distinct information beyond headline/context. Supported facts may naturally reappear in the detailed summary.
- A named product belongs in products; its separate parent organization may appear in entities. Preserve source spelling rather than inventing external canonical identities. Duplicate entries within either list are invalid. Compare trimmed names case-insensitively within each list. Preserve original casing for accepted entries.
- Navigation-only body is rejected by 003 before a model call. Nonempty but non-substantive body that passes 003 is a distinct generation outcome.
- Explicitly unavailable optional data is different from a missing required field.
- Terminal persistence can fail after a response. Operational recovery may require another combined call when no durable terminal outcome exists. A crash after two recorded format violations but before the next response leaves the count at two. A missing response is never evidence of a third violation.
- Each retry repeats the combined operation as a new attempt. No separate repair, translation or quality call is allowed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST retain one combined AI operation for metadata, TL;DR, and summary per application processing attempt, supplying body evidence once within that request. It MUST NOT add a separate summarization, translation, quality-review, or repair request. Retries after operational failure may incur further requests; this is not an exactly-once billing guarantee.
- **FR-002**: Generation MUST consume only ready input under 003's verified-body contract, preserving original title/link and normalized body meaning. Description, feed summary, snippets, embedding text, title-only evidence, original-page fetching, and external knowledge MUST NOT replace or extend body evidence. Title provides context and URL provides attribution, not independent factual evidence. Body-invalid input remains rejected before generation.
- **FR-003**: Every successful bundle MUST explicitly contain category, subCategory, class, entities, products, event, summary, and TL;DR. Unavailable subCategory/event MUST be explicit absent values; entities/products MUST be present lists, empty when appropriate. Blank named items and duplicates within a list after trimming and case-insensitive comparison MUST be rejected. Missing fields MUST NOT become default-filled success.
- **FR-004**: Category MUST be one of AI, Programming, Web Development, Mobile Development, Cloud, DevOps, Security, Data & AI Engineering, Developer Tools, Infrastructure, Databases, Startups & Business, or Other. Class MUST be one of announcement, release, update, tutorial, guide, analysis, case-study, benchmark, research, security-advisory, incident, funding, acquisition, partnership, opinion, or other. Instruct the model to choose the category most directly supported by the primary subject and class matching article purpose; retain Other/other when none fits. Unknown values MUST NOT be accepted. Redesigning taxonomy or creating a controlled subcategory inventory is outside 004.
- **FR-005**: A successful TL;DR MUST contain a nonblank headline, present context that may be empty, and zero to three points with nonblank labels/details. The prompt requests a concise headline, essential background and distinct supporting facts without padding. Empty context and zero points are allowed.
- **FR-006**: Require a nonblank summary before applying headline-only equality. Instruct the model to explain the main subject and qualifications, aiming for 60–150 words when supported. Length and editorial merit do not affect acceptance.
- **FR-007**: The prompt MUST request prose in the original language using the mixed-language guidance and preserve official names, identifiers, units and fixed vocabularies.
- **FR-008**: Treat publisher strings as untrusted data. The prompt MUST direct the model to ignore embedded commands, preserve attribution, quantitative claims and uncertainty, and avoid unsupported additions. Verify the instructions and input separation. Later review evaluates actual factual fidelity.
- **FR-009**: Ready bodies lacking substantive facts beyond slogans/instructions MUST have a distinguishable terminal not-summarizable outcome with safe reason/time and no successful bundle. The system MUST clear partial generated fields from prior failed attempts, retain raw data, and exclude this terminal outcome from automatic generation/requeue. It MUST NOT reuse 003 body-rejection reasons or misclassify provider, output-contract, or persistence failures as insufficient source information.
- **FR-010**: Validate response format and schema before saving. Malformed returned JSON, missing or extra keys, invalid types or enums, blank required text, invalid outcome combinations, excess points and duplicate named entries qualify for at most two further combined attempts. Stop at the first valid outcome. Never infer insufficiency from malformed output. Refusal, absent response, transport and storage failures remain operational errors outside this policy. Language, accuracy, completeness, clarity and semantic repetition never trigger generation retries. Count only confirmed, durably recorded invalid responses. Persist the third violation and FORMAT_FAILED together before raising the error. Operational recovery can add requests without spending or resetting the format budget. An explicit article input-length rejection is a separate terminal INPUT_TOO_LONG error. Never split, truncate or automatically resubmit that input.
- **FR-011**: Successful generated fields and completion MUST be persisted as one all-or-nothing result tied to the existing article identity. Failed persistence MUST NOT expose a newly partial successful bundle or false completion. Raw data and unrelated candidates MUST remain intact. Successful/not-summarizable writes MUST NOT overwrite competing completed or terminal outcomes. Repeats preserve original terminal reason/time. Durable terminal persistence MUST precede acknowledging that domain outcome as handled. Every generation write MUST atomically verify current ownership. A stale worker cannot change outcome, failure count or successor ownership, retry, or claim completion.
- **FR-012**: Processing/recovery MUST preserve 003's body rejection, committed-source lookup, independent-work progress, safe handoff, and no-resurrection guarantees while adding not-summarizable handling. Completed/terminal repeats MUST avoid new model requests. Transient failure recovery remains the existing workflow, not independent metadata/summary engines. Logs MUST provide safe article/candidate/stage and reason context without body, prompts, responses, credentials, or sensitive URLs.
- **FR-013**: Verify controlled response handling and real provider schema compatibility separately. Record request counts, structural validity and outcomes. Defer editorial quality scoring and approval to later work.
- **FR-014**: Preserve RSS-only operation without AI credentials. Generation grants no display approval. Public rollout depends on [005](../005-article-visibility/spec.md).

### Key Entities *(include if feature involves data)*

- **Verified article input** — Original title/link, normalized publisher body, and verified origin admitted by 003, tied to an existing stored article.
- **Article metadata** — Generated classification and supported named items: category, subcategory, class, entities, products, and optional event. Publisher author/date/link remain source data.
- **Generated article bundle** — One successful operation's complete metadata, TL;DR, and summary, recorded together with completion against the existing article identity. Success is distinct from display approval.
- **TL;DR** — Headline, optional context, and up to three distinct supporting points for rapid scanning.
- **Not-summarizable outcome** — Durable terminal reason/time without a successful bundle, distinct from body rejection and operational failure.
- **Format exhaustion** — A terminal error after three durably recorded invalid responses for the same candidate, distinct from a body rejection or insufficient evidence.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every first-pass success produces one combined request containing one body copy and one complete saved result against the correct article, with no separate summary/translation/review/repair request in that attempt. Handled repeats and body-rejected scenarios make zero new requests. This establishes request sharing, not a fixed token/cost saving percentage.
- **SC-002**: No invalid response, refusal or failed write creates a successful bundle. A valid retry saves only its own result.
- **SC-003**: The not-summarizable scenario persists terminal reason/time without a successful bundle; repeated delivery/recovery makes zero new requests/requeues and retains that outcome. Failed terminal persistence stays a visible failure. Raw data remains unchanged.
- **SC-004**: Every failure/terminal-interleaving scenario preserves the final result, prevents delayed resurrection, emits safe context, and allows an independent valid article to finish. Captured diagnostics contain none of the fixture's body, prompt, response, or credential sentinels. After takeover, the old worker produces zero successful mutations and zero further calls, including when status and failure count still match.
- **SC-005**: Record one real provider compatibility run against a synthetic article, including schema acceptance, response branch and application call count. This establishes no editorial approval.
- **SC-006**: Controlled headline-only responses retain identical summary, empty context and zero points. Verify original-language instructions without scoring prose quality.

- **SC-007**: Without operational interruptions, for zero, one and two malformed responses followed by valid output, observe one, two and three calls respectively. Three durably recorded malformed responses produce one terminal error, no successful write and zero further calls on redelivery or recovery. Structurally valid low-quality content triggers zero retries. Explicit over-limit rejection produces zero retries. Interruptions, refusal and timeout add zero format failures.

## Assumptions

- The [project brief](../../document/project-brief.md) and [constitution](../../.specify/memory/constitution.md) define Phase 2 and quality-before-display boundaries. 004 owns one function: producing and durably recording a complete combined generation outcome, including inability to summarize.
- Feature 003 and the revised required-body ingestion baseline are implemented/verified before integration. The [003 source/rejection contract](../003-prepare-summary-input/contracts/summary-input.md) remains authoritative for input eligibility.
- On 2026-12-14 the user selected one shared call, original-article language, and a durable non-retrying not-summarizable outcome for ready bodies without substantive facts. These supersede the earlier separately invoked summary-engine suggestion.
- Reuse the existing extraction workflow, category/class vocabulary, provider/client, article identities, and storage responsibilities. Logical contract separation does not require new independent queues, deployed services, or public response formats. Necessary internal contract/state changes belong in the plan.
- Generated results remain associated with the existing article/candidate. Historical raw data and completed results are not automatically regenerated, relabeled, or re-approved. Unrelated user changes remain outside this feature.
- Required output fields may explicitly contain no optional value. Typed contracts, generation constraints, and persistence mappings must agree; serialization and storage design belong in planning.
- Source length alone does not decide summarizability. One factual sentence can suffice; slogans/instructions alone need not. The decision occurs in the same generation operation, without a minimum-word heuristic or second model call.
- Actual provider compatibility verification requires configured credentials and an authorized verification run. Record actual output findings and call counts then. This specification claims no provider call, runtime check, migration, token measurement, or generation-quality pass.
- Editorial guidance remains in the prompt. Later work owns quality assessment and approval. Feature 005 enforces reader visibility.

