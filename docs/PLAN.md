# Teacher Box plan

Active plan only, in English. Completed releases — [`archive/plans/`](archive/plans/README.md);
don't read them unless the task needs history.

## How to use

- A release is a `## vX.Y.Z` section (or `## Next release` until the number is known): goals (2–5
  lines), new/changed ADRs, then stages.
- Stages are numbered globally, continuing from the archive. Substeps: `85.1`, `85.2`, … Tags: **B**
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
- **Archiving** (skill `release`): in the release commit move the whole section to
  `archive/plans/vX.Y.Z.md`, add a row to `archive/plans/README.md`, move unfinished items to
  Backlog. This file keeps only unreleased work and the Backlog.

## Next release

Goals: the teacher's check of 0.62.3 — panes of one colour, a calmer student schedule pane, the
FAB and nav menu motion, the teacher's account apart from the settings.

### 471. Teacher's check of 0.62.3 (F)

- [x] 471.1 **F** The student's schedule side pane drops its own `surface-container-low` and
  list-row tone and takes the shared `tb-pane` surface, as the teacher's schedule
  (`schedule/student/my-schedule-page.ts`). *simple*
- [x] 471.2 **F** The same side pane under the mini-month gets fixed tabs «Предстоящие» (upcoming
  lessons, requests) and «История» (`?tab=history`); the calendar subscription moves to «Мой
  аккаунт» of a student and a parent (`account/account-page.ts`); screens, wiki and help follow.
  *simple*
- [x] 471.3 **F** FAB: the open FAB of `tb-fab-menu` rounds with a real radius (half its height), so
  the overshooting spring no longer flashes sharp corners on a press; open, it turns primary at
  every width, the rail too (`shared/ui/fab-menu.ts`). *simple*
- [x] 471.4 **F** The hovered state layer of the rail and of `tb-nav-menu` survives a page
  transition (`styles/_motion.scss`: `transition-delay` while `data-tb-page` is set); a choice of
  the Materials detail in the query (`course`, `tab`) fades the detail pane
  (`data-tb-detail-params`, `core/routing/page-transitions.ts` `pageMotion`,
  `features/materials/materials-page.ts`). *simple*
- [x] 471.5 **F** The teacher's «Аккаунт» is a page of its own, `/teacher/account`
  (`features/account/account-page.ts`, like the student's and the parent's), so it no longer
  leads where «Настройки» does: the `account` category and its phone row leave
  `settings-categories.ts` / `settings-page.ts` (the bare `/teacher/settings` opens «Портал»),
  `shell.ts` links `<area>/account` for every role, `NavItem.except` is gone, and the old
  `/teacher/settings/account` redirects (`app.routes.ts`). Help «Настройки», wiki, screens updated.
  *simple*

## Backlog

Feature proposals with detailed plans (progress report, packages, invoices, parents, quizzes,
self-booking, calls, spaced repetition) — [`roadmap/`](roadmap/README.md); move one here as a
release when the teacher picks it.

Left from 0.62.3 (470): the dialog and the courses menu were not checked live in the browser;
`favicon.ico` and `apple-touch-icon.png` were drawn by a script from the glyph outline, the `.ico`
was not opened in a browser tab.

Left from 0.62.2 (469): the one autosaving «Что прошли» card was not checked live in the
browser, and the e2e suite was only type-checked.

Left from 0.62.1 (468): a video with captions in one language was checked live only by the
teacher; «Мои запросы» of the plan's AI pane was not checked live (no AI on the dev instance).
A deactivated student who stays a member of a group may come back into lessons a group series
generates later (`ScheduleDirectory.membersOf` does not filter by access) — check and decide.

Left from 0.62.0 (467.6): the AI side pane of the lesson-plan editor was not checked live; neither
was the course saved from Профиль surviving a reload.

Left from 0.57.0 (449.1): the student card actions (3 buttons, 371 px) overflow a 375 px phone;
the schedule toolbar → calendar gap and the `.tb-ops` section margins are child margins, not the
parent's gap; lesson rows, student-side cards with data and the teacher homework / Materials lists
were measured only empty; «Позвать» and the tab ripple on touch were not checked live.

Decided against on 2026-11-15 (don't propose again without a new reason): `no-store` of homework
attachments stays (a shared computer must not keep files); one language of the dictionaries per
load; Caddy alone instead of Caddy in front of nginx; colours on the board list; times in the
portal time zone; search in the remaining long lists and list-detail for the review queue.
