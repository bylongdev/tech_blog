# Feature Specification: Background Article Image Storage

**Feature Branch** — Pending implementation from `dev`

**Created** — 2026-12-07

**Status** — Draft

**Input** — Download and store images from URLs already associated with a normalized article. Process images in the background after article ingestion. Retain the available images for future thumbnail selection.

## Clarifications

### Session 2026-12-07

- Q: Which articles should be processed automatically when image downloads are first enabled? → A: Process newly saved articles automatically. Process articles already in storage only when the project owner explicitly requests it.
- Q: How should the system handle a temporary image download failure? → A: Retry automatically at a fixed interval, at most twice after the initial attempt, then report the image as failed if no attempt succeeds.
- Q: How should the project owner select existing articles for on-demand image processing? → A: Select one or more specific articles. Leave all other existing articles untouched.
- Q: When may background image processing start for an individual article? → A: After fetching and normalization have finished and the standardized article has been committed to storage.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Keep copies of images from stored articles (Priority: P1)

As the project owner, I can keep a copy of each eligible image associated with a stored article so that a later feature can choose a thumbnail from the images we have collected.

**Why this priority** — Image storage adds assets for later use while keeping the current ingestion workflow independent of image providers.

**Independent Test** — Use stored article records and a controlled set of image URLs. Hold one image response open while ingesting a new article. Check the article records, saved image copies, and image outcomes independently.

**Acceptance Scenarios**

1. **Given** a normalized article with two eligible image URLs has been saved, **when** background image processing succeeds, **then** both image files are stored and linked to that article and their original URLs.
2. **Given** an article has no stored image URL or has yet to be saved, **when** background image processing runs, **then** it makes zero image download requests for that article.
3. **Given** one image request is slow or unavailable, **when** article ingestion continues and other images are available, **then** normalized articles remain available, other images can be saved, and the affected image has a visible failure outcome.
4. **Given** an image was already stored for an article, **when** the same article and URL are processed again, **then** only one stored image record exists for that pair and the successful file is retained.
5. **Given** an image request fails temporarily, **when** an automatic retry returns a valid image, **then** one image is stored and previously successful images remain available. If the initial attempt and both retries fail, the image is reported as failed and automatic attempts stop.
6. **Given** a stored URL or redirect is unsafe, or a response is invalid as an image or exceeds the configured download limit, **when** processing encounters it, **then** it records a rejection and retains no file from that response.
7. **Given** two existing articles with image URLs and a newly saved article, **when** automatic processing runs, **then** it attempts the new article only. When the project owner requests one of the existing articles, it processes that selection and leaves the other existing article untouched.

### Edge Cases

- If an article repeats the same image URL, it has one stored image record for that URL.
- If an article can never yield a valid image, the saved article remains available for downstream processing.
- A failed or incomplete download leaves no file marked as successfully stored.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** — Start background image processing only after article fetching and normalization finish and the article record is committed. Use the image URLs stored on that record. Automatically process eligible articles saved after first enablement. On request from the project owner, process one or more explicitly selected existing articles. Skip articles with no image URLs.
- **FR-002** — Article fetching, normalization, and storage MUST be able to complete while image processing is unavailable, slow, or failing. Image processing MUST report its own outcomes independently of RSS ingestion.
- **FR-003** — The system MUST download each distinct eligible image URL for the article and store the actual image file. Each saved image MUST retain its article association, original URL, and a reference that lets future processing retrieve the stored file.
- **FR-004** — A failed download MUST be observable per image. Retry temporary failures automatically at a fixed interval, up to two retries after the first attempt. Report exhausted downloads as failed. Rejected URLs and responses are ineligible for automatic retries. Success, failure, or retry for one image MUST leave its article and successful sibling images available.
- **FR-005** — Repeated or overlapping processing of the same article and URL MUST result in at most one successful stored image for that pair. Incomplete downloads MUST remain unavailable as successful assets.
- **FR-006** — Image retrieval MUST use public HTTP(S) destinations, including after redirects. The system MUST reject unsafe destinations, invalid image content, and responses above its download limits. Diagnostics MUST exclude credentials and image response contents.
- **FR-007** — The system MUST retain multiple successful images for an article as candidates for later thumbnail selection.

### Key Entities *(include if feature involves data)*

- **Normalized article** — An already-saved article and its associated source image URLs.
- **Article image** — A stored image file, its original URL, the article it belongs to, and a retrievable storage reference.
- **Image download outcome** — The observable result for one article and image URL, such as stored, temporarily failed, or rejected.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** — In the controlled sample, every reachable eligible URL associated with a saved article yields one retrievable image with the correct article and URL association. Articles without image URLs generate zero download requests.
- **SC-002** — With one fixture image response held open, a newly ingested article is available before that response is released. An independent successful image remains retrievable and a failed image has its own reported outcome.
- **SC-003** — Reprocessing or overlapping processing yields zero duplicate stored images for the same article and URL. A successful automatic retry produces one retrievable image. A recurring temporary failure yields one initial attempt and two retries, followed by a failed outcome with no fourth attempt.
- **SC-004** — Unsafe destinations, invalid content, and over-limit responses produce zero successful stored files and have an observable rejection outcome.
- **SC-005** — A reviewer can retrieve all successful image candidates associated with a sampled article that supplied multiple image URLs.
- **SC-006** — At first enablement, existing articles generate zero automatic image requests. Newly saved articles are processed automatically. A request for selected existing articles generates image requests for the selected eligible articles only.

## Assumptions

- Image processing reads saved image URLs for new articles and explicitly requested existing articles. It does not fetch article pages again.
- The project owner approved storing image files on a Docker volume and recording associations, original URLs, relative storage keys, and outcomes in `ArticleImage`. The technical plan will specify wiring, retry timing, supported formats, and download limits.
- Thumbnail ranking, automatic thumbnail selection, image resizing, article UI changes, and publishing are outside this specification.
- **Follow-up — Article and image retention.** Separate specifications will define how long to keep articles and downloaded image files, when those periods start, and what happens to related data when they expire. This feature does not implement expiration or retention cleanup.
