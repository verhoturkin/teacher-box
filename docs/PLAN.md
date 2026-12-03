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

### 485. Audit: spacing and one rule per pattern (F)

Paths are under `frontend/src/app/`. Measured live at 1440×900 and 375×812.

- [x] **485.1** *simple* — Spacing: calendar events have 3 px side / 2 px top padding and almost
  no gap to their column (`features/schedule/ui/schedule-calendar.scss`), give them M3-sized
  inner padding and a gap; the «Декабрь» card of Today has its title at the card edge and its
  figures 16 px further in (`features/home/week-figures.ts`,
  `features/billing/home/finance-widget.ts`, `.tb-figures`), align them; on a phone Today has
  48 px between «Занятия сегодня» and «Отметить занятия» and 16 px between the other sections
  (`features/home/teacher-home.ts`,
  `today-lessons.ts`, `todo-queue.ts`), make it one gap; the «·» in billing operations is 8 px
  (flex `gap`) on the left and a space on the right (`.tb-ops__who`,
  `features/billing/teacher/billing-overview-page.ts`), make it symmetric; the label «Оценка» is
  4 px above its chips in `features/homework/teacher/review-sheet.ts` (fields use 8–12 px). Also
  `docs/wiki/AI-assistant.md:45` still says «у поля «Что прошли»» (the field is «Запись для
  учеников» since 484.4).
- [x] **485.2** *complex* — One rule for an action in a list row: on Today «Отметить» sits under
  the text and starts at the icon column (52 px left of the title), while «Проверить» in the next
  card is on the right (`features/home/todo-queue.ts`); «Отправить ссылку» of
  `features/notifications/teacher/student-messengers-panel.ts` the same, 7 px under the avatar and
  not full width although design-system §10 says row buttons go under the text full tile width on
  a narrow list. Decide in `tb-list` (`styles/` list rules) once: trailing on wide lists, under
  the text column and full width on narrow ones; update §10 and the gallery sample.
- [x] **485.3** *simple* — At most one filled button per page (§8): the assignment page has
  «Проверить 1 работу» in the header and «Проверить» in the row
  (`features/homework/teacher/assignment-page.ts`); the student's «Сдать» list on the cabinet home
  has four filled «Открыть» and the parent sees the same filled buttons for work they cannot hand
  in (`features/home/student-home.ts`, `features/homework/student/my-homework-page.ts`); row
  actions become tonal (or text), the parent's read-only rows open as a whole row.
- [x] **485.4** *simple* — The grade of `features/homework/teacher/review-sheet.ts` is filter chips
  («1–5» outlined, the selected «Без оценки» filled on its own row); make it a connected button
  group (§8: unselected tonal, selected primary) with «Без оценки» as a segment of the same group.
- [x] **485.5** *simple* — One title style for equal cards of the assignment editor: «Кому» is
  14/500, «Курс» and «Материалы» 16/700, «Задание» 16/400
  (`features/homework/teacher/editor/editor-header.ts`, `editor-extras.ts`, `editor-materials.ts`,
  `assignment-editor-page.ts`).
- [x] **485.6** *simple* — One colour rule for amounts: a lesson charge «−1 800 ₽» is on-surface on
  «Оплаты» and in the student card overview but red on the student card's «Оплаты» tab
  (`features/billing/teacher/student-payments-tab.ts`, `features/billing/ledger/ledger-list.ts`):
  plus — success, minus — on-surface, red only for a debt; write the rule in §2 / §10.

### 486. Audit: colour accents (F)

- [x] **486.1** *simple* — Leading icons by meaning instead of one secondary tone (`tb-list__lead`):
  payment — success-container, lesson — secondary, waiting review — warning, overdue —
  error-container, AI — tertiary; an overdue assignment gets a «Просрочено» danger tag instead of
  «Выдано» + plain text (`features/homework/teacher/assignments-page.ts`, the student card
  overview, `features/billing/ledger/ledger-list.ts`). Update §2 / §10.
- [x] **486.2** *simple* — The student's colour on every avatar the teacher sees: Today's lessons
  (`features/home/today-lessons.ts`) and the global search (`core/search/global-search-view.ts`)
  show the neutral avatar while billing, students and schedule use `TeacherColors`.
- [ ] **486.3** *complex* — Calendar events: ten saturated fills next to each other read as a
  rainbow and hide the status; use the label container fill with a 4 dp stripe of the student's
  colour and show past / done / cancelled by fill or icon
  (`features/schedule/ui/schedule-calendar.scss`, the event content of the calendar). Our design
  decision — record it in `docs/screens/schedule.md` and §2, check both themes and the gallery.
- [ ] **486.4** *simple* — Balance and figures: the balance bar of the student's «Оплачено» card
  turns warning when the advance covers one lesson or less
  (`features/billing/teacher/student-balance-card.ts` and the cabinet card); billing KPIs
  «Поступило» and «Авансы» get success / tertiary value colour
  (`features/billing/teacher/billing-overview-page.ts`).

### 487. Audit: usability (F)

- [ ] **487.1** *simple* — Today's «Проверить работы» rows all start «Проверьте работу»: the title
  becomes «student · assignment», the supporting line the hand-in time
  (`features/home/todo-queue.ts`, `features/home/i18n/`); the same for «Отметьте занятие» (title —
  group or student, supporting — date and time).
- [ ] **487.2** *simple* — «Ещё запланировано: N» and «Ещё открытых: N» of the student card become
  links to their tab (`features/students/student-card.ts`, `features/schedule/i18n/`); the lesson
  card shows the student or group under its title; the placeholder «Например: разобрали Past
  Simple…» of the lesson notes becomes subject-neutral
  (`schedule/teacher/lesson-summary-section.ts`).
- [ ] **487.3** *simple* — «По неделям» of billing draws future weeks as 0 ₽
  (`features/billing/teacher/billing-overview-page.ts`): show only weeks up to today in the
  current month.
- [ ] **487.4** *simple* — Global search (`core/search/global-search-view.ts`): highlight the
  match, no e-mail as the student's supporting text (class / group instead), a taller result panel
  before it scrolls.
- [ ] **487.5** *complex* — One date style: «30.11.2026 14:36», «сдано сегодня, 14:36», «пн,
  30.11», «нояб. 2026 г. – дек. 2026 г.» side by side; relative «сегодня / завтра / пт, 4 дек.»
  in lists and «30 нояб. – 6 дек.» for a week range, through `shared/dates`; update §14.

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
