# Tech Blog Project Brief

**Status** — Draft

## 1. Business Context

The project owner follows technology news and engineering updates from several publishers and company blogs. Keeping up means checking those sites individually to see what has been published since the last review.

Tech Blog starts as a personal news dashboard. It brings recent articles from selected sources into one place so the project owner can scan the day’s updates and open the original articles of interest.

## 2. Project Objective

The initial release of Tech Blog will support the project owner’s daily technology news review. It will bring recent articles from selected RSS feeds into a single list, allowing the project owner to scan headlines and open original articles without checking each publisher’s site separately.

The intended outcome is to spend less time checking for updates across the selected sources.

## 3. Scope

### Phase 1 — Source Inventory and Article Ingestion

- Create an inventory of the selected publishers and their RSS feeds.
- Fetch articles from the listed feeds.
- Normalize fetched articles to the agreed article schema so downstream processing receives a consistent input.

### Phase 2 — AI Summarization and Quality Review

- Send standardized articles to an AI agent to generate a short TL;DR and a more detailed summary.
- Review generated summaries against agreed quality criteria, including factual accuracy, coverage of key points, and clarity.
- Approve summaries for display once they meet the quality criteria. The review method and approval threshold remain open.

### Phase 3 — Reading Experience and UI Design

- Show the TL;DR by default so readers can scan articles quickly.
- Let readers expand an entry to read the detailed summary.
- Provide a button that opens the full article on the publisher’s website.
- Define the layout and interaction details in a separate UI design discussion.

### Phase 4 — Hardening, CI/CD, and Source Adaptation

- Investigate and fix defects identified in the end-to-end workflow.
- Run security checks and test ingestion, summarization, and display.
- Set up CI/CD workflows with GitHub Actions.
- Add AI-assisted support for adapting to changes in source formats. The level of automation and the review process for proposed adaptations remain open.

Cross-source duplicate filtering remains an unscheduled follow-up. Grouping different articles about the same event is outside the current scope.

## 4. Feasibility

**Phase 1 can build on the existing ingestion pipeline.** The repository already has a source registry, an RSS fetch job, and article storage in PostgreSQL. The main work is to confirm the initial source list, agree on the standardized article schema, and check whether articles from each selected feed can be mapped to it reliably. [Source registry](../apps/workers/sources/registers/source.registry.ts) · [Fetch job](../apps/workers/jobs/fetch-sources.job.ts)

**Phases 2 and 3 depend on proving summary quality.** The repository has an OpenAI API integration and an article listing. The proposed workflow still needs to demonstrate that it can generate a useful TL;DR and a detailed summary, review both against the original article, and display approved content. A representative sample from the selected sources will help determine how much review is needed before summaries can be shown. [OpenAI client](../apps/workers/agents/lib/openai/openai.client.ts) · [Article listing service](../apps/backend/src/services/article.service.ts)

**Phase 4 has a separate feasibility question.** Evaluate AI-assisted source adaptation against examples of changed feed formats to establish which changes the system can handle and which still require a manual update.

## 5. Constraints

- **Source availability and format.** Article ingestion depends on the availability and structure of the selected RSS feeds. Publishers may change feed URLs, field names, or content formats. These changes can interrupt ingestion or leave some article fields incomplete.
- **Article quality after normalization.** Standardized articles must preserve the publisher’s meaning and attribution. Missing source data should remain identifiable, and incomplete articles may limit what the AI can summarize reliably.
- **AI summary quality.** The TL;DR and detailed summary must stay faithful to the available source material. Summaries must meet the agreed quality criteria before they appear in the reading interface.
- **Duplicate and similar coverage.** A feed may repeat entries, and different publishers may cover the same story. The current ingestion code skips repeated entries with the same identifier from the same source. Filtering across publishers remains a follow-up. [Article persistence](../apps/workers/services/crud/save-articles.service.ts)

## 6. Dependencies

| Dependency | Role in the project |
| --- | --- |
| **Publisher RSS feeds** | Phase 1 depends on accessible RSS feeds from the selected publishers. The initial source list will determine which feeds need to be verified. |
| **PostgreSQL and Redis** | The existing workflow uses PostgreSQL to store articles and Redis to queue background processing jobs. |
| **OpenAI API** | The repository already uses the OpenAI API for article processing. Phase 2 plans to use this integration to generate summaries. Access to the API and suitable credentials are required for summarization. Verify whether the Phase 1 ingestion and normalization flow runs end to end with AI processing disabled. |
| **GitHub Actions** | Phase 4 will use GitHub Actions for CI/CD. Deployment targets and permissions will be defined when the delivery workflow is planned. |

## 7. Success Criteria

| Phase | Success criterion | How to verify |
| --- | --- | --- |
| **1 — Source Inventory and Article Ingestion** | Recent articles from the selected RSS feeds are fetched and conform to the agreed article schema. | Validate a sample from each selected feed against the schema and check that titles, publisher names, and original links match the source. |
| **2 — AI Summarization and Quality Review** | The TL;DR and detailed summary accurately reflect the source, cover its main points, and meet the agreed quality criteria before display. | Compare a sample of generated summaries against their source articles and record which pass the review. |
| **3 — Reading Experience** | The project owner can review the same set of sources faster using Tech Blog and can move from the TL;DR to the detailed summary or original article. | Time a daily review using the current process and Tech Blog, then verify that summaries expand and original article links open correctly. |
| **4 — Hardening, CI/CD, and Source Adaptation** | The end-to-end flow passes the agreed tests and security checks, the GitHub Actions workflow runs successfully, and AI-assisted adaptation is evaluated against representative feed changes. | Review test and workflow results. Record which feed changes the system handles and which still need manual updates. |

The freshness target, summary approval threshold, and target reduction in daily review time remain open. Measure the current review time before evaluating the reading experience.
