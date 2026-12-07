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

## v1.3.0

Goals: UI audit bugs of 2026-12-07 on the teacher's screens — the student card, Settings,
the list-detail screens and the side nav. Minor release (489.4 and 489.6 change screens); no ADR (489.4 and 489.6 update
`docs/screens.md`, the wiki and help articles).

### 489. UI audit bugs (F)

- [x] 489.1 *simple* — Student card: on scroll the floating label of a filled field
  («Имя и фамилия») draws over the sticky tabs. Give the tab bar an opaque surface and a stacking
  context above the content. Entry: `features/students/card-tabs.ts`, `student-card.ts`.
- [x] 489.2 *simple* — Student profile tab: its field-group cards are filled without an outline,
  unlike the Settings cards. Use the one outlined card style of Settings (`docs/design-system.md`
  cards). Entry: `features/students/student-profile-tab.ts`, `student-guardians-card.ts`,
  `features/settings/portal-settings-card.ts` (the reference).
- [x] 489.3 *complex* — Materials and Students (list-detail): on first render one wide pane shows,
  then the divider with its handle appears. Render the final layout from the first frame (layout
  state known before paint, no late class/signal). Entry: `shared/ui/panes.ts`
  (`injectListDetail`), `features/materials/materials-page.ts`, `features/students/students-page.ts`.
- [x] 489.4 *complex* — Settings: merge «Google Календарь» and «Подписка на календарь» into one
  card «Занятия в вашем календаре» with two options: Google Calendar (lessons appear at once,
  changes follow) and a subscription link (any calendar — Apple, Outlook, phone; updates with a
  delay). Texts ru/en, wiki and help articles `calendars`/`settings`. Entry:
  `features/schedule/i18n/ru.ts` (`title: 'Google Календарь'`, `'Подписка на календарь'`) and
  their cards in `features/schedule/`.
- [x] 489.5 *simple* — Side nav: «Задания» (`tb-i-assignment`) and «Материалы»
  (`tb-i-library_books`) icons look alike. Pick a distinct Material Symbol for Материалы (e.g.
  `folder_open` / `book_2`), add it to the icon subset if missing. Entry:
  `core/layout/teacher-layout.ts`, `core/layout/family-layout.ts`, the `tb-i` icon font.
- [x] 489.6 *complex* — Student «Связь» card: the video meeting becomes one row like the messenger
  row — icon + «Комната портала» (or the external link's host) and actions «Отправить ученику» /
  «Своя ссылка»; the link field shows only after «Своя ссылка» (or when a link is set); the
  explanatory paragraph goes (it stays in help). Entry: `features/meetings/settings/`
  (`meetings-settings-panel.ts`), `features/meetings/i18n/ru.ts` (`'Видеовстреча'`, `link`),
  `features/students/student-profile-tab.ts`; wiki and `docs/screens.md`.
- [x] 489.7 *simple* — Side nav brand: a long portal name («Английский с Аленой») wraps. A name
  that doesn't fit one line is set one step smaller (title-medium instead of the current role);
  still at most two lines. Entry: `core/layout/side-nav.ts` (`tb-side-nav__brand-name`),
  `core/layout/side-nav.scss`.

### 490. Release 1.3.0

- [ ] 490.1 *complex* — Skill `release` for 1.3.0: help articles and screenshots of the changed
  screens (Settings calendar card, student «Связь», side nav), E2E spec, CHANGELOG, version bump,
  delete this section from the plan.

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
