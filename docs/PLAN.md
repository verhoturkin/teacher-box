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

## v1.3.2

Goals: any participant of a portal board (teacher or member student) updates its card preview on
save and exit, not only the teacher.

### Stage 493 — Student board previews

- [x] 493.1 **B**, *simple* — Move board preview upload/clear to `/api/boards/{id}/preview` with
  `boards.requireAccess(user, boardId)` in `BoardPreviewController` and `PreviewService`; update
  `BoardPreviewIntegrationTests`, `endpoint-roles.txt`, and `docs/modules/boards.md`.
- [ ] 493.2 **F**, *simple* — Switch `BoardsApi.uploadPreview` / `clearPreview` to
  `/api/boards/{id}/preview` and enable previews for students in `BoardPage`; update
  `board-sync.ts`, `boards-api.spec.ts`, `board-page.spec.ts`, and `docs/modules/boards.md`.

### Stage 494 — Release 1.3.2

- [ ] 494.1 **B/F**, *simple* — Skill `release` for 1.3.2 (patch: stage 493): E2E test for
  student-generated board preview, `CHANGELOG.md`, version bump (`backend/pom.xml`,
  `frontend/package.json`, `frontend/package-lock.json`), recapture screenshots if local stack runs,
  verify, delete this section from `docs/PLAN.md`.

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
