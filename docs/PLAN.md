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

## v1.3.1

Goals: billing history shows what changed the balance. A charge cancelled when the lesson outcome
is re-marked in the schedule («Итог занятия изменён в расписании») or by the teacher looks like an
extra debit; it never counted, so the student and the guardian don't see it, and the teacher sees
it only on request. Voided payments stay visible to everyone (money really moved).

### Stage 490 — cancelled charges out of the history

- [x] 490.1 **F** *simple* — the student's and the guardian's history leave out lessons with status
  `CANCELLED` (`billing/ledger/ledger-entries.ts`, used by the cabinet and guardian pages; the
  teacher's `teacher/student-payments-tab.ts` passes a flag to keep them). The teacher's student
  history hides them behind a «Показать отменённые» toggle, off by default. Voided payments
  unchanged. Check the bot's «Оплаты» (`billing/chat`) lists no cancelled charges either (**B** if
  it does). Wiki page of the student's payments and help articles in both languages.
- [x] 490.2 **B** *complex* — re-marking a lesson outcome must not flood the student with notices:
  check what `BillingNotices` sends on `LessonCompletionRevoked` followed by a new
  `LessonCompleted` for the same lesson (removed charge + new charge). If it sends two notices,
  send none for a revoke that is replaced by a charge of the same amount, or one «charge changed»
  notice otherwise (`BillingNotices`, `ScheduleListener`); module test with the revoke-and-recharge
  scenario. Update `docs/modules/billing.md`.

- [x] 490.3 **F B** *simple* — the teacher's operations journal on «Оплаты»
  (`billing/teacher/billing-overview-page.ts`, `GET /api/teacher/billing/operations`,
  `BillingQueryService.operations`) still lists cancelled charges as «Отмена · … · без списания»,
  0 ₽, also under the «Пропуски» chip. Hide `CANCELLED` lessons by default and show them with the
  same «Показать отменённые» toggle as the student history (490.1): place it neatly next to the
  filter chips (chip row on wide screens, wrapping on compact) with the `m3-expressive` skill, not
  as a separate bar; «Пропуски» then means charged absences only. The CSV export
  (`operations.csv`) follows the toggle (a query parameter, default without cancelled). Also
  remove the «Все в Учениках» link from the «По ученикам» pane header (it only opens the students
  section). Tests, `docs/modules/billing.md` (operations journal), help article «Оплаты» in both
  languages.
  *Toggle dropped on 2026-12-08 (490.1, 490.3): cancelled charges are never shown — not in the
  journal, the student history, the CSV or the monthly report.*

### Stage 491 — the roster's «нет занятий»

- [x] 491.1 **F** *simple* — the students list says «нет занятий» for a student who has conducted
  lessons but none ahead (found in the 490 browser check): the line is the nearest upcoming lesson
  (`features/students/students-page.ts` `nextLine`, text `noLessons` in `students/i18n/{ru,en}.ts`),
  so the wording is wrong, not the data. Say «нет запланированных занятий» / «no lessons scheduled»
  (check `docs/glossary.md`), for groups too; update `students-page.spec.ts` and the help article of
  the students list in both languages if it quotes the text.

### Stage 492 — release 1.3.1

- [ ] 492.1 *simple* — Skill `release` for 1.3.1 (patch: fixes of stages 490–491): help articles,
  screenshots, E2E spec, CHANGELOG, version bump, delete this section from the plan.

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
