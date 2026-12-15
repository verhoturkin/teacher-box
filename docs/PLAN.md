# Teacher Box plan

Active plan only, in English. A finished release section is deleted at the release; git and the
release tag keep it (`git show vX.Y.Z:docs/PLAN.md`).

## How to use

- A release is a `## vX.Y.Z` section (or `## Next release` until the number is known): goals (2–5
  lines), new/changed ADRs, then stages.
- Stages are numbered globally, continuing from the last release. Substeps: `85.1`, `85.2`, … Tags: **B**
  backend, **F** frontend, **D** docker/infra.
- A substep names its entry points — files, classes, endpoints, routes
  (`schedule/teacher/lesson-details-dialog.ts`, `ScheduleService.cancel`) — so the work starts there
  instead of a repository search.
- Every new substep carries a complexity mark — *simple* (mechanical edit, docs, config) or
  *complex* (architecture, big refactor, subtle bug) — so the user or an orchestrating agent picks
  the model: smaller for simple, larger for complex. Several complex substeps do not share a
  session.
- Each substep ends with a green `./scripts/verify.sh` and a commit that also ticks its `[x]`.
- Partly done? Tick it and note in italics what was dropped and where it went (Backlog or next
  release).
- **Releasing** (skill `release`): in the release commit delete the whole section, moving
  unfinished items to Backlog. This file keeps only unreleased work and the Backlog.

## v1.5.0

Goals: in-portal PDF viewer for the teacher (PDF.js with text selection, search, thumbnails, visual
page selection and rectangular area snippet to a board), live insert into an already open board,
a reusable visual page picker for homework, lesson plans and boards, uploaded audio and video in
Materials with in-portal playback for teacher and student, links/embeds on Excalidraw boards, board
ergonomics (auto-locked inserted images and configurable mouse-button panning), and a mini video
window when sharing the screen in a call.

ADRs: new `docs/adr/0078-teacher-pdf-viewer.md` (self-hosted PDF.js worker, `Range` streaming,
`BroadcastChannel` live board insert) and `docs/adr/0079-board-embeds-and-media.md` (portal audio
and video embeds plus existing video hosts without opening CSP to new external origins).

### Stage 496 — PDF streaming and live board insert

- [x] 496.1 **B**, *simple* — Support HTTP `Range` requests (`Accept-Ranges: bytes`, 206 Partial
  Content via Spring `ResourceRegion`) on `GET /api/teacher/textbooks/{id}/file` and
  `GET /api/me/textbooks/{id}/file` in `TeacherTextbooksController`, `MyTextbooksController` and
  `TextbookResponses` (keep `nosniff`, `no-store` and auth), with MockMvc tests for full, partial
  and unsatisfiable ranges.
- [x] 496.2 **F**, *complex* — Live insert into an already open Excalidraw board and PNG snippet
  transfer: extend `BoardInsert` and `ToBoardDialog` (`features/boards/to-board/board-insert.ts`,
  `to-board-dialog.ts`) to accept a PNG `Blob` (uploaded via `PUT /api/boards/{id}/files/{fileId}`
  for Excalidraw or copied via `ClipboardItem` for external boards) and deliver inserts over
  `BroadcastChannel` to an open `BoardPage` (`features/boards/board-page.ts`,
  `editor/material-insert.ts`), falling back to a new tab when no tab acknowledges.

### Stage 497 — In-portal teacher PDF viewer

- [x] 497.1 **F**, *complex* — Add lazy-loaded `pdfjs-dist` with a self-hosted worker (no CDN,
  Angular build asset, CSP check, `scripts/initial-imports.mjs` clean, fake loader in `@testing/`
  for Vitest) and add `docs/adr/0078-teacher-pdf-viewer.md` (+ row in `docs/adr/README.md`).
- [x] 497.2 **F**, *complex* — Full-screen teacher PDF viewer `/teacher/textbooks/:id`
  (`features/textbooks/viewer/pdf-viewer-page.ts`, `app.routes.ts`): canvas rendering with zoom and
  page navigation, `TextLayer` for text selection and copy, full-document search (`Ctrl+F`) with
  highlights and next/previous navigation, collapsible thumbnail rail and page-grid mode, checkbox
  and `Shift`-click multi-page selection.
- [x] 497.3 **F**, *complex* — Viewer selection actions and area snippet tool: floating action bar
  («Выбрано: с. …», «На доску» via `TextbookToBoardDialog`, «Создать задание» to
  `/teacher/homework/new?textbook=<id>&pages=…`, «Сбросить»); «Текст / Фрагмент» mode with a
  rectangular crop overlay rendering the area to PNG (`page.render` transform) and sending it via
  `ToBoardDialog` or copying to clipboard.

### Stage 498 — Entry points, visual page picker and docs

- [x] 498.1 **F**, *simple* — Open teacher PDFs in `/teacher/textbooks/:id` (with `?page=N` where
  bound) from `TextbooksFeed` (`features/textbooks/teacher/textbooks-feed.ts`),
  `homework/ui/textbook-list.ts` and `textbooks/teacher/plan-textbooks.ts`; pre-fill bound textbook
  and pages from `?textbook=&pages=` in `AssignmentEditorPage`
  (`features/homework/teacher/assignment-editor-page.ts`).
- [x] 498.2 **F**, *complex* — Reusable visual page picker dialog
  (`features/textbooks/viewer/page-picker-dialog.ts`, exported in `features/textbooks/parts.ts`):
  thumbnail grid over the PDF.js loader with checkbox and `Shift`-click selection returning a
  normalized `PageRanges` string; wire «Выбрать визуально» beside the pages input in
  `BindTextbookDialog`, `TextbookToBoardDialog` and `PlanTextbooks`.
- [ ] 498.3 **F**, *simple* — Update RU/EN help articles (`features/help/articles/teacher/`),
  `docs/wiki/` pages, `docs/modules/{textbooks,boards,homework}.md` and `docs/screens.md`.

### Stage 499 — Audio and video in Materials

- [ ] 499.1 **B**, *simple* — Add `AUDIO` and `VIDEO` to `TextbookFormat` and `TextbookKind`,
  magic-byte detection in `TextbookFiles` (mp3, wav, ogg, webm, m4a/aac, flac; mp4, webm, mov/m4v),
  no page count or cut-outs (`textbooks.not-paged`), Flyway migration if `CHECK` constraints cover
  `kind`/`format`, and tests (`TextbookFilesTest`, `TextbookServiceTest`,
  `TeacherTextbooksControllerTest`, `MyTextbooksControllerTest`).
- [ ] 499.2 **F**, *complex* — In-portal audio and video player dialog for teacher and student
  (`features/textbooks/media/media-player-dialog.ts`, exported in `parts.ts`): native
  `<video controls>` and seekable audio player with playback speed (`0.75x`–`2x`) and download;
  wire clicks on `AUDIO`/`VIDEO` items in `TextbooksFeed`, `MyTextbooksFeed`,
  `homework/ui/textbook-list.ts` and `textbooks/teacher/plan-textbooks.ts`; add «Видео» and «Аудио»
  kinds/filters in `TextbookDialog` (auto-selected from file), `MaterialsPage` and
  `MyMaterialsPage`.

### Stage 500 — Board links and embeds

- [ ] 500.1 **F**, *complex* — Enable links and safe `embeddable` elements in Excalidraw
  (`features/boards/editor/excalidraw-island.ts`, `board-canvas.ts`, `excalidraw-data.ts`): allow
  clickable `http(s)` links, restrict embeds to already-allowed CSP video hosts (YouTube, Rutube,
  VK Video) and portal audio/video URLs (no new external CSP origins), add custom `renderEmbeddable`
  rendering `<video controls>` / `<audio controls>` for portal media (resolving teacher vs student
  file URL by role, with a clear fallback on 404) and `iframe` for allowed video hosts; write
  `docs/adr/0079-board-embeds-and-media.md` (+ row in `docs/adr/README.md`).
- [ ] 500.2 **F**, *simple* — Send audio and video from Materials to a board: extend `BoardInsert`,
  `ToBoardDialog` and `editor/material-insert.ts` with an `embed` mode placing an `embeddable`
  element on an Excalidraw board (including live insert via `BroadcastChannel`) or copying the link
  for an external board; enable «На доску» for `AUDIO`/`VIDEO` in `TextbooksFeed`
  (`features/textbooks/teacher/textbooks-feed.ts`).
- [ ] 500.3 **F**, *simple* — Update RU/EN help articles
  (`features/help/articles/{teacher,student}/`), `docs/wiki/` pages,
  `docs/modules/{textbooks,boards}.md` and `docs/screens.md`.

### Stage 501 — Board ergonomics (auto-lock images and pan button)

- [ ] 501.1 **F**, *simple* — Auto-lock inserted images on transfer to an Excalidraw board
  (`features/boards/editor/material-insert.ts`): set `locked: true` on every inserted `image`
  element (textbook pages, assignment pictures, picture-mode tasks, PNG snippets) so the eraser
  leaves them intact while keeping the enclosing `frame` and text elements unlocked; update
  `material-insert.spec.ts`, `docs/modules/boards.md`, RU/EN help articles
  (`features/help/articles/{teacher,student}/`) and `docs/wiki/`.
- [ ] 501.2 **F**, *complex* — Configurable pan mouse button in the Excalidraw editor
  (`features/boards/editor/board-canvas.ts`, `board-page.ts`, `features/boards/i18n/texts.ts`):
  add a device setting (`tb.board.pan`, middle button / right button) to the board main menu beside
  «Колесо мыши»; in right-button mode intercept right-button drag past a small threshold (4–5 px)
  on the canvas to pan (`scrollX`/`scrollY` scaled by `zoom`) and suppress `contextmenu`, while a
  plain right-click still opens Excalidraw's context menu; add unit tests (`board-canvas.spec.ts`,
  `board-page.spec.ts`) and update `docs/modules/boards.md`, RU/EN help articles
  (`features/help/articles/{teacher,student}/`) and `docs/wiki/`.

### Stage 502 — Call mini-window during screen sharing

- [ ] 502.1 **F**, *complex* — Keep participants' video visible during screen sharing
  (`features/meetings/call/call-layout.ts`, `call-window.ts`, `call-window.scss`, `call-pip.ts`,
  `call-controls.ts`): when the local user starts sharing their screen, open Document PiP (falling
  back to a prominent one-click «Свернуть в миниатюру» action if browser user activation expires
  after `getDisplayMedia`); inside PiP during own screen sharing show the other participants'
  cameras (not the recursive own screen) with a compact «Вы показываете экран» indicator and
  stop-sharing button; fix narrow PiP layout when a remote participant shares their screen so
  cameras stay visible instead of clipped by the `14rem` strip; update RU/EN help articles,
  `docs/modules/meetings.md` and `docs/screens.md`.

### Stage 503 — Release 1.5.0

- [ ] 503.1 **B/F/D**, *complex* — Cut release `1.5.0` per the `release` skill: check RU/EN help
  articles and `docs/wiki/`, recapture `site/screens/` (RU + EN), extend `e2e/tests/` suites,
  update `CHANGELOG.md`, bump versions (`backend/pom.xml`, `frontend/package.json`,
  `package-lock.json`), refresh `upgrade/previous-release.sql`, delete the `## v1.5.0` section
  from `docs/PLAN.md`, run `./scripts/verify.sh` and `./scripts/release-version.sh`, commit as
  `chore(release): 1.5.0`.

## Backlog

Feature proposals with detailed plans (progress report, packages, invoices, parents, quizzes,
self-booking, calls, spaced repetition) — [`roadmap/`](roadmap/README.md); move one here as a
release when the teacher picks it.

Left from 0.62.1 (468): a video with captions in one language was checked live only by the teacher.

Left from 0.57.0 (449.1): student-side cards with data and the teacher homework / Materials lists
were measured only empty. Left from 472.1: «Позвать» was not checked live (it needs a teacher
inside a LiveKit call, which the built-in browser has no camera for; the e2e call suites cover the
call), and the tab ripple was checked with a mouse press only, not a real touch.

Decided against on 2026-11-15 (don't propose again without a new reason): `no-store` of homework
attachments stays (a shared computer must not keep files); one language of the dictionaries per
load; Caddy alone instead of Caddy in front of nginx; colours on the board list; times in the
portal time zone; search in the remaining long lists and list-detail for the review queue.
