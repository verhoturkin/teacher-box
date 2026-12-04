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

Goals: fix the UI remarks of 2026-12-04 (lesson card, settings, Today, student screens, board).

### 488. UI remarks (F)

A head start for 488.1–488.3 and 488.5 is in `git stash` «488 head start…» (branch
`fix/ui-audit-bugs`): take the part of your substep with `git checkout stash@{0} -- <files>`,
check it, finish it.

- [x] **488.1** *simple* — Lesson card: the «Видеовстреча» button and the «Итог» toggle differ in
  height — make them equal (`schedule/ui/lesson-card.ts`, `meetings/ui/join-lesson-button.ts`,
  `togglebutton` in `core/theme/teacher-box-preset.ts`); drop the AI «Черновик» of «Что прошли»
  (`schedule/teacher/lesson-summary-section.ts`, `AiApi.lessonSummary`, its i18n keys). The
  backend endpoint stays: `MarkLessonsChatAction` still drafts summaries.
- [x] **488.2** *simple* — Settings: only the chosen category scrolls, the category list stays
  (`settings/settings-page.ts`, sticky `.tb-settings__nav`).
- [x] **488.3** *simple* — Today, «Отметить занятия»: a single button («Отметить») stays beside
  the text in a narrow card, not under it (`home/todo-queue.ts`, `tb-list__trail--inline`).
- [x] **488.4** *simple* — Student schedule: no gap between the mini calendar and the tabs
  «Предстоящие | История» (`schedule/student/my-schedule-page.ts`); give it the section gap.
- [x] **488.5** *complex* — Compact full-screen dialog (`tb-d--full`) enters from the bottom edge
  and leaves down (M3 enter/exit beyond screen bounds: emphasized decelerate 400 ms in, emphasized
  accelerate 200 ms out, no fade; reduced motion — fade only): `styles/_motion.scss`,
  `styles/_tokens.scss`; design-system dialog motion.
- [x] **488.6** *complex* — Board: the frame tool on the main toolbar, not in «More tools»
  (`boards/editor/excalidraw-island.ts`). Excalidraw 0.18 has no prop for the toolbar: an own
  tool button beside the shapes that sets `activeTool: frame` and shows its pressed state.
- [x] **488.7** *complex* — Student home: the hero card made like the teacher's
  (`features/home/`, the teacher's hero as the reference).
- [x] **488.8** *complex* — Student card (teacher's): proposals only, no code — 2–3 variants of
  reorganising the tabs (duplicated data between tabs) and the profile (one save instead of a
  «Сохранить» per setting), for the user to pick; then substeps for the chosen one. *The user
  picked variant «В» (2026-12-04): no Overview, the profile one form; 488.10–488.12.*
- [x] **488.9** *complex* — Label palette of students and groups: more colours (today 10) and the
  existing ones a little softer, still apart from each other: `LABEL_REFERENCES` in
  `core/theme/computed-colors.ts`, `core/theme/label-colors.ts`, `npm run colors`, the colour
  names in `core/i18n/`, `gallery/colour/label-colours.ts`; new values in the backend
  `identity/domain/LabelColor.java` (a migration only if a constraint lists them; ADR-0077).
- [x] **488.10** *complex* — Student and group card without «Обзор»: tabs «Занятия | Задания |
  Оплаты | Профиль», «Занятия» by default; the header carries what Overview summed up — chips of
  the next lesson and of homework waiting for review, the balance always (no «except Overview and
  Оплаты» rule), of messengers only the warning «Нет мессенджера»; old `?tab=overview` links open
  «Занятия». Entry points: `features/students/` (`student-card.ts`, `card-head.ts`,
  `CARD_TABS`), the group card; `docs/screens/students.md`, help `teacher/{ru,en}/students.ts`,
  `groups.ts`, wiki, e2e that open Overview.
- [x] **488.11** *complex* — The profile is one form: name, e-mail, phone, note, default topic,
  colour, course and tags (the «Теги» tab goes; `?tab=tags` opens «Профиль») with one sticky row
  «Отмена · Сохранить» shown while there are changes; one save writes the profile, the tags and
  the course (existing `PUT`s; a failed second write keeps the form open with the error, a retry
  is safe); leaving with changes asks «Отменить изменения?» (`guardUnsaved` + `canLeave` for the
  students page). Under the form, actions that apply at once: «Связь» (messengers + the video
  link, edited only here), «Родители», «Вход в кабинет». The same for the group
  (`group-profile-tab`). Design-system: the sticky action row (ours, as on «Портал»); help,
  wiki, e2e. *The user's review (2026-12-04): the fields are still a jumble and the save row sits
  mid-page, unnoticed — 488.11a.*
- [x] **488.11a** *complex* — The profile, reworked after the review of 488.11 (6e973a00):
  - **Groups:** the form is section cards with a headline each — «Контакты» (name, e-mail,
    phone), «Занятия» (default topic, course, colour), «Теги» (with «Что увидит ИИ»), «Заметка»;
    under them a heading «Связь и доступ» over what applies at once — «Связь», «Родители», «Вход
    в кабинет» (and the price until 488.12). Two columns from expanded (the settings grid).
  - **Save in the card header:** «Отмена · Сохранить» leave the form and stand at the end of the
    card's tab row (`student-card.ts` / the group card, `card-tabs.ts`), in one place at any
    scroll, only on «Профиль»; with changes «Сохранить» is filled and a dot marks the tab
    «Профиль»; without them the pair is hidden (or «Сохранить» disabled — pick by M3, the
    full-screen dialog's Save in its header as the reference). Compact: the same in the pane
    header. The in-form `.tb-save-row` goes unless «Портал» still needs it.
  - The same for the group profile. Design system, screens doc, help, wiki, e2e follow.
  - *Changed by the user during the work (2026-12-04):* «Теги» stay a tab of their own (as before
    488.11, saved at once); every section of Профиль is the settings section card, all in one grid
    so the two columns have no gaps; no heading «Связь и доступ». Compact keeps the pair in the
    sticky tab row (the pane header scrolls away in a single pane).
- [x] **488.12** *simple* — The lesson price is edited only on «Оплаты» (a row «Цена занятия ·
  1 500 ₽» with an edit icon button), off the profile; the same for the group
  (`student-price-card`, the billing tab of the card); help `billing.ts`, wiki.
  *Done in 080a31ae for the student only (the group card has no «Оплаты»), then reverted by the
  user (2026-12-04): the price of a student and of a group in different places is worse; the
  price stays in Профиль for both.*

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
