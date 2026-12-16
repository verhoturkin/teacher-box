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

## v1.5.1

Goals: fix post-1.5.0 issues in the teacher PDF viewer, board navigation, and Materials FAB —
correct the board back route, hide the redundant visual picker when sending pages from the PDF
viewer, rename the «Создать» FAB item from «Учебник» to «Материал», prevent the crop action bar
from being clipped at page edges, and auto-scroll the PDF thumbnail rail with the document.

### Stage 504 — PDF viewer, board back link and Materials FAB fixes

- [ ] 504.1 **F**, *simple* — Fix board «Back» fallback route when opened directly or in a new tab
  (`features/boards/editor/board-page.ts`, `board-page.spec.ts`): replace the non-existent
  `/teacher/boards` and `/cabinet/boards` routes with `/teacher/materials?tab=boards` and
  `/cabinet/materials?tab=boards`, and update `board-page.spec.ts`.
- [ ] 504.2 **F**, *simple* — Hide the redundant «Выбрать визуально» button in
  `TextbookToBoardDialog` when opened from the PDF viewer
  (`features/textbooks/teacher/textbook-to-board-dialog.ts`,
  `features/textbooks/viewer/pdf-viewer-page.ts`, `textbook-to-board-dialog.spec.ts`,
  `pdf-viewer-page.spec.ts`): add an optional `allowVisualPicker = input(true)` input on
  `TextbookToBoardDialog` (omitting the button and `<tb-page-picker-dialog>` when `false`) and pass
  `[allowVisualPicker]="false"` from `PdfViewerPage`.
- [ ] 504.3 **F**, *simple* — Rename the «Учебник» item in the «Создать» FAB to «Материал» /
  “Material” (`core/i18n/ru.ts`, `core/i18n/en.ts`, `features/materials/i18n/ru.ts`,
  `features/materials/i18n/en.ts`, `core/layout/create-menu.spec.ts`,
  `features/help/articles/teacher/{ru,en}/textbooks.ts`,
  `features/help/articles/articles-text.spec.ts`, `docs/screens/materials.md`).
- [ ] 504.4 **F**, *complex* — Prevent the PDF fragment-selection floating action bar from being
  clipped by the page frame (`features/textbooks/viewer/pdf-crop-overlay.ts`,
  `pdf-crop-overlay.spec.ts`): move `overflow: hidden` from `:host` onto a dedicated mask wrapper
  around `.tb-pdf-crop__box` so `.tb-pdf-crop__actions` is not clipped at page edges, and clamp the
  floating bar horizontally and vertically against the host bounds (with an inside fallback when
  neither below nor above fits); cover corner and tall selections in `pdf-crop-overlay.spec.ts`.
- [ ] 504.5 **F**, *simple* — Auto-scroll the PDF viewer thumbnail rail to keep the active page
  thumbnail visible while scrolling the document (`features/textbooks/viewer/pdf-thumbnails.ts`,
  `pdf-thumbnails.spec.ts` or `pdf-viewer-page.spec.ts`): in `mode() === 'rail'`, react to
  `currentPage()` changes and scroll the active thumbnail item into view
  (`scrollIntoView({ block: 'nearest' })`), with unit tests.

### Stage 505 — Release 1.5.1

- [ ] 505.1 **B/F/D**, *complex* — Cut release `1.5.1` per the `release` skill: verify RU/EN help
  articles and `docs/wiki/`, update `CHANGELOG.md`, bump versions (`backend/pom.xml`,
  `frontend/package.json`, `package-lock.json`), delete the `## v1.5.1` section from
  `docs/PLAN.md`, run `./scripts/verify.sh` and `./scripts/release-version.sh`, commit as
  `chore(release): 1.5.1`.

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
