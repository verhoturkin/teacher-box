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

## Next release

Goals: install the portal without a terminal — a form on the project site writes the settings.

### 483. Install from a web page (D)

- [x] **483.1** *simple* — Settings generator on the site: `site/install.html`,
  `site/en/install.html`, `site/install.js` (no network, secrets made in the browser) produce a VPS
  user-data script for `scripts/install.sh` and a `.env` for NAS / Portainer; `install.sh` takes
  the teacher password from `TEACHERBOX_IDENTITY_TEACHER_PASSWORD`; test
  `scripts/site-install.test.mjs` in `verify.sh docs`; wiki `Install.md`, `site/README.md`.

### 484. Interface audit fixes (F)

Goals: fix the bugs and design-system drift found in the interface audit (2026-12-03).

- [x] **484.1** *simple* — Three display bugs: the label of a prefilled `tb-portal-name-field`
  lies over its value on setup step 1 (`settings/fields/portal-name-field.ts`, filled by
  `portalForm.reset` in `settings/setup/setup-page.ts` `showPortal`; the field has no `p-filled`);
  «Ноябрь 2026 Г.» in `schedule/ui/mini-month.ts` (`.tb-mini-month__title` has
  `text-transform: capitalize`, upper-case only the first letter); the rail label «Администратор»
  breaks inside the word («Администрато / р», admin account item of the navigation rail).
- [x] **484.2** *simple* — Outlined textareas become filled `.tb-field` (design-system §9): «Что
  прошли» of the lesson card (schedule) and «Комментарий» of the homework review pane.
- [x] **484.3** *complex* — Phone (375 px) deep link to `/teacher/students/:id` opens scrolled to
  the bottom of the page and stays blank until the user scrolls (seen twice); find the cause (scroll
  restoration, view transition, the list pane of `tb-panes--single`) and fix it.
- [x] **484.4** *complex* — After sign-in the admin «Состояние» (`/admin/status`) opens with its
  pane (`div.tb-pane__scroll`) scrolled about 260 px down: the focus lands on the help «?» of
  «Адрес портала» in the right column (`aria-label` «Справка: Резервные копии и адрес портала»)
  instead of the page start; find who moves the focus on navigation (`core/routing`, `core/a11y`,
  the admin status page) and fix it for every page. Also the lesson card shows «Что прошли» twice
  (section title and the field label of `schedule/teacher/lesson-summary-section.ts`).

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
