# schedule

Lessons with optional weekly repetition (student or group), attendance, student reschedule / cancel
requests, reminders, calendar feeds (ICS), Google Calendar sync, teacher off-time. Depends on:
`shared`, `identity::api`, `meetings::api` (room links), `textbooks::api` (lesson plans),
`homework::api` (lesson homework). Schema `schedule`. ADRs: [0008](../adr/0008-schedule.md),
[0011](../adr/0011-groups-and-group-lessons.md), [0012](../adr/0012-meetings-and-boards.md),
[0049](../adr/0049-lesson-owned-repetition.md), [0053](../adr/0053-lesson-title-and-topic.md),
[0071](../adr/0071-courses-lesson-plans-and-bank.md).

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Rules** (time, repetition, attendance, requests, reminders, calendars; start here), **Contract**
(`schedule::api`), **Data** (summary, plan, homework), **REST and bot**, **Frontend**.

## Rules

- **Time:** a lesson stores its start as `Instant`; its repeat rule stores weekday, local time and
  dates in the instance time zone (DST does not shift lessons; `InstanceTimeZone`, read per call).
  The UI gets the zone from `GET /api/me/schedule/settings`.
- **Repetition** ([ADR-0049](../adr/0049-lesson-owned-repetition.md)): a lesson owns Once or every
  1–4 weeks, with an optional inclusive end date. `OccurrenceGeneration` extends the rolling horizon
  (lesson rules, 12 weeks by default) nightly; a shorter horizon removes no lessons, a longer one
  fills series up on the next run. Occurrence boundaries use the immutable original date, not the
  actual (moved) time. «Only this» keeps the original date and marks an exception; «this and
  following» uses it as the boundary, ends the old rule and replaces untouched future occurrences,
  anchoring the time to the edited lesson. Completed, charged, cancelled, individually edited and
  prepared (with a plan or homework) lessons remain. Once keeps the selected lesson and stops later
  repetition. Tombstones prevent deleted occurrences from regenerating. Unique
  `(series_id, series_date)` is an internal occurrence key; `repeat_rules` is generation metadata.
  Repeat events aggregate notices; generation does not notify per occurrence.
- **Title and topic** ([ADR-0053](../adr/0053-lesson-title-and-topic.md)): `title` (≤ 500) names
  the lesson and repeats with its rule; `topic` (≤ 500) is what this lesson covers — only on
  `lessons`, never copied by a series or a «this and following» edit. An empty title is not stored:
  calendars, ICS, Google, the bot and notices show the student's or group's name. ICS / Google put
  the title into the event name and «Тема: …» into the description.
- **Overlaps:** one teacher → any overlap is `409 schedule.overlap`; the UI asks and retries with
  `allowOverlap`.
- **Participants** (`lesson_participants`): one for an individual lesson; a group lesson and the
  lessons a group series generates take the current members — a deactivated student who stays in the
  group is left out (`ScheduleDirectory.currentMembers`); `GroupChanged` updates only future planned
  lessons; `GroupArchived` stops series and cancels future lessons. `StudentDeactivated` stops the
  student's own series, cancels their planned lessons («Ученик отключён») and takes them off planned
  group lessons; reactivation brings nothing back, only later generated group lessons include them.
- **Outcome:** after the start the teacher marks «Проведено» / «Пропуск»; for a group — per
  participant (attended, missed — paid, excused — not paid). Each mark publishes `LessonCompleted`
  with a `completionId`; a correction publishes `LessonCompletionRevoked` (a changed mark links the
  pair: `replacedBy` on the revoke, `replaces` on the new `LessonCompleted`). Statuses: scheduled,
  conducted, missed, cancelled; a not-held lesson can be deleted or restored.
- **Student requests:** move (with a proposed time) or cancel; the teacher approves or declines in
  one dialog (toggle «Согласовать | Отклонить», default approve; the new time and «Засчитать как
  пропуск» only for an approval; a busy time asks «Всё равно перенести»). Cancelling later than the
  late-cancellation window (24 h by default) is marked late — the teacher decides if it counts as
  missed. In a group lesson an early «Не приду» is accepted at once (excused); a move moves it for
  everyone. A teacher edit of a lesson with an open request makes it `OUTDATED`.
- **Requests from a parent** ([ADR-0069](../adr/0069-guardians.md)): a guardian asks on a child's
  behalf through the same `ChangeRequestService.request` — the request is the child's
  (`student_id`), its sender `requested_by`. `RequestView` adds `guardianId` / `guardianName`
  (`null` when the student asked); `LessonChangeRequested.guardianId` makes the teacher's notice and
  bot list say «запрос от родителя (Анна)». The answer (`LessonChangeResolved`) is one notice to the
  child; `notifications` copies it to the guardians.
- **Free times:** the move dialogs show the free windows of the chosen day, e.g. «9:00–11:30»
  (`tb-free-times`: consecutive starts of `GET /api/me|teacher/schedule/free-times` collapsed, end =
  last start + lesson length); a window fills in its start; a teacher's typed time that fits no
  window gets «Это время занято».
- **Working hours:** one range for every day in the teacher's zone (`workStart` / `workEnd`,
  `HH:mm`, default 08:00–21:00). Free times start at `workStart` and the whole lesson ends by
  `workEnd` (`TeacherAvailability.freeTimes` adds the rest as busy for `SlotFinder`); the time grid
  of `ui/schedule-calendar.ts` shows them, rounded out to whole hours and widened to lessons outside
  them. A manual time outside them stays possible.
- **Availability:** the student sees the teacher's busy time without names (lessons, Google busy,
  off-time) and cannot ask to move onto it; the teacher may override. Off-time (`off_times`):
  one-off ranges or weekly windows, periods computed on the fly.
- **Reminders:** every 5 min `LessonReminders` publishes `LessonStartingSoon` for the reminder
  intervals (24 h and 1 h by default), only the nearest if several are due; reset on reschedule.
- **Lesson rules** (`LessonRulesService`, read per call): `GET/PUT /api/teacher/schedule/settings`
  (`defaultDurationMinutes` 15–480, `lateCancellationMinutes` 0 – 7 d, `reminderMinutes` ≤ 3 of
  15 min – 7 d, `horizonWeeks` 4–26, `workStart` before `workEnd`; else 422
  `schedule.settings-*-invalid`).
- **ICS feed:** `/api/public/schedule/<token>.ics` (256-bit token, hash stored, shown once): the
  teacher's has all lessons with names; a student's — own lessons (group name instead of names); a
  guardian's — every lesson of their current children once, titled «Маша — Занятие» («Маша, Петя —
  Занятие группы «Б1»» for siblings; calendar «Занятия детей — …»); a guardian without current
  children gets 404, like a deactivated student. Written in the feed owner's language
  (`CalendarTexts`, [ADR-0036](../adr/0036-server-texts-in-the-users-language.md)); Google events in
  the teacher's language at sync.
- **Google Calendar:** OAuth web flow with the teacher's own client (Settings → Lessons; env vars
  win), scope `calendar.app.created` (+ optional `calendar.freebusy`), own «Teacher Box» calendar,
  one-way sync every minute (`GoogleSyncJob`), network calls outside transactions; `invalid_grant` →
  `GoogleCalendarDisconnected`. Code exchange, refresh, revoke and error mapping are
  `shared.http.GoogleOAuth` (shared with `platform` backups); `GoogleApi` keeps the Calendar calls.
  Redirect via `Portal.link`. Proxy `TEACHERBOX_SCHEDULE_GOOGLE_PROXY` (administrator, live).
- `joinUrl` of a lesson = its own link or the student's / group's room from `MeetingRooms` (an
  external link or the built-in call, [ADR-0030](../adr/0030-livekit-calls.md)).

## Contract (`schedule::api`)

Events: `LessonScheduled`, `LessonRepeatScheduled`, `LessonRepeatStopped`, `LessonRescheduled`,
`ScheduledLessonCancelled`, `LessonRestored`, `LessonDeleted`, `LessonStartingSoon`,
`LessonChangeRequested`, `LessonChangeResolved`, `LessonCompleted`, `LessonCompletionRevoked`,
`GoogleCalendarDisconnected`; enums `CancelledBy`, `ChangeKind`. Lesson events carry `groupId` and
participants; `LessonScheduled`, `LessonStartingSoon` and `LessonCompleted` carry `title` (`null` =
default), the first two also `topic`. Consumers: `billing` (completion), `notices/`.

**Lesson journal** ([ADR-0072](../adr/0072-ai-reads-the-period-journal.md), for `ai`):
`LessonJournal.ofStudent(studentId, from, to)` (`ScheduleQueries`) — the student's lessons, alone or
in a group, whatever the outcome, starting on the days `[from, to]` of the instance time zone,
oldest first, as `JournalLesson` (start, minutes, title, topic, `groupId`, `LessonOutcome` for this
student, `cancelledBy`, summary, `planId`, `assignmentIds`; no private notes). Outcome: cancelled —
`CANCELLED`; else by attendance — `EXPECTED` → `PLANNED`, `ATTENDED`, `EXCUSED`, `MISSED` →
`LATE_CANCELLED` for a one-student lesson cancelled late and charged (`cancelledBy` set), `MISSED`
otherwise. Unknown student — none; over 400 days or `to` before `from` — 422
`schedule.range-invalid`.

**Notices** (`notices/`, [ADR-0061](../adr/0061-modules-write-their-notifications.md)):
`ScheduleNotices` listens to the module's events synchronously (in the publishing transaction) and
publishes `shared.notice.NoticeRequested` per recipient: texts in every language
(`ScheduleNoticeTexts`, `ScheduleNoticeFormats`), a `ScheduleNoticeKind`, the link
(`/cabinet/schedule`, `/teacher/schedule`, a shared summary and a student's reminder —
`/cabinet/schedule?lesson=<id>`, a lost calendar — `/teacher/settings?open=calendar`), the bot
subject of an open request (`LessonChangeRequested.CHAT_SUBJECT`) and a reminder's room (`joinUrl`:
the «Подключиться» button; the text has no address). Golden texts: `notices/schedule.txt`,
`ScheduleNoticesGoldenTest`.

## Data

`repeat_rules`, `repeat_exceptions`, `lessons`, `lesson_participants`, `lesson_assignments`,
`change_requests` (`requested_by`), `lesson_notes`, `reminders_sent`, `feeds`, `off_times`,
`google_connection`, `google_events`, `google_oauth_states`, `settings` (one row: default duration,
late cancellation, reminders, horizon — ISO-8601, empty = default; working hours).

- **Summary:** `lessons.summary` (4000, Markdown, shown to participants) and `summary_updated_at`;
  saved by its own `UPDATE` without the lesson `version` (never conflicts with time edits; last
  write wins). Allowed for a started, not `CANCELLED` lesson, not an individual `MISSED` one (errors
  `schedule.lesson-cancelled`, `-not-started`, `-missed`, `schedule.summary-too-long`). Series edits
  do not touch it. Nothing is sent: students read it in their lesson history
  ([ADR-0073](../adr/0073-lesson-summary-not-sent.md)). Calendar lists, ICS and Google carry none of
  these fields.
- **Private notes:** `lesson_notes (lesson_id, student_id, note, updated_at)` — read-only (nothing
  writes them), shown to the teacher only in the lesson details and the student's history; deleted
  with the lesson.
- **Plan** (ADR-0071): `lessons.plan_id` (unique `ux_lessons_plan`) — a working plan of `textbooks`,
  one per lesson and a plan on at most one lesson; its own `UPDATE` without `version`. With a plan,
  `summary` holds only the deviations from it (`null` — all by the plan); the bot asks «что прошло
  не по плану». Moving keeps the link; deleting the lesson drops it and leaves the plan (`textbooks`
  does not listen to `schedule`); a deleted plan leaves a dangling id: reads answer 404.
- **Homework** (ADR-0071): `lesson_assignments (assignment_id PK, lesson_id → lessons on delete
  cascade, position)` — working assignments, many per lesson in link order, an assignment on at most
  one lesson; no `version`; loaded as `Lesson.assignmentIds`. Deleting the lesson drops the links,
  the assignments stay.
- A lesson with a plan or homework is **prepared** (`Lesson.prepared()`): like a charged one,
  `deleteUntouchedOfSeries` and `LessonRepetitionService.protectedLesson` keep it in «this and
  following» edit, cancel and delete.

## REST and bot

`/api/teacher/schedule/**`: lessons, requests, unmarked, `summary` (today's counters plus
`weekConducted` / `weekMissed` in the current Monday–Sunday week), `off-times`, `google`,
`settings`. `GET lessons?from&to` takes `studentId` (group lessons included) or `groupId`; both →
`schedule.filter-invalid`, unknown id → empty. `/api/me/schedule/**`: lessons, requests, busy,
feed, settings, summary. Public ICS feed and Google callback.

- **Lesson edits:** POST / PUT accept `repeatWeeks` (0–4), `repeatUntil`; PUT / cancel / DELETE
  accept `scope` (`ONLY` / `FOLLOWING`) and optional optimistic `version` / `repeatVersion` (the UI
  sends them). `GET lessons/{id}/following` lists affected / protected lesson IDs and the rule
  version before a bulk action. Student requests always concern one occurrence.
- **Summary:** `PUT lessons/{id}/summary` (blank clears) returns the details: the teacher's `GET
  lessons/{id}` has `summary`, `summaryUpdatedAt`, `notes[]`; `GET /api/me/schedule/lessons/{id}`
  has `summary` only (not their lesson — 404); lists have none.
- **Plan** (`LessonPlanLinks`): `PUT lessons/{id}/plan {planId | null}` returns the details; checked
  by `textbooks::api.LessonPlans.checkLinkable` — no plan 404 `textbooks.plan-not-found`, a bank
  original 409 `schedule.bank-item`, on another lesson 409 `schedule.plan-linked`, a new plan on a
  cancelled lesson 422 `schedule.lesson-cancelled` (removing is allowed); the same plan is a no-op.
  Every lesson view has `planId`. The student reads `GET /api/me/schedule/lessons/{id}/plan` (`id`,
  `title`, `body`, `textbooks[]` with `pages`, `videos[]` — `transcript` only with
  `transcriptShown`) and `GET …/plan/textbooks/{textbookId}` (bound pages via `Textbooks.content`, a
  whole textbook via `Textbooks.file`, a download); another student's lesson 404
  `schedule.lesson-not-found`, no plan 404 `schedule.plan-not-found`, a textbook not in the plan 404
  `schedule.textbook-not-found`, the teacher 403.
- **Homework** (`LessonHomeworkLinks`): `POST lessons/{id}/homework {assignmentId}` and
  `DELETE …/homework/{assignmentId}` return the details; checked by
  `homework::api.Assignments.checkLinkable` — 404 `assignment.not-found`, a bank original 409
  `schedule.bank-item`, on another lesson 409 `schedule.assignment-linked`, a new link on a
  cancelled lesson 422 `schedule.lesson-cancelled`; repeats and removing a missing link are no-ops.
  The teacher's views have `assignmentIds`; the student's and guardian's an empty list.
- **History** of held lessons (`CONDUCTED` / `MISSED`, group lessons included, newest first, paged
  by `before` = start of the last item, `limit` 1–100, default 20): `GET
  /api/teacher/schedule/students/{id}/history` (date, title, topic, status, attendance, `summary`,
  the student's private `note`), `…/groups/{id}/history` (no notes, no attendance), `GET
  /api/me/schedule/history` (own, `summary` only); every entry has `planId`.
- **Report:** `GET /api/teacher/schedule/students/{id}/report?from&to` — the lesson journal with
  counts `held`, `missed`, `excused`, `cancelledByStudent`, `lateCancellations` and `lessons`; a
  group lesson counts for each participant; unknown student — zeros; teacher only.
- **Upcoming:** `GET /api/teacher/schedule/students/{id}/upcoming` (group lessons included) and
  `…/groups/{id}/upcoming` read up to 400 days of lessons not yet ended. `series[]` — repeat rules
  alike but for the weekday merged into one item (`weekdays`, `startTime`, `durationMinutes`,
  `intervalWeeks`, `since`, `endsOn`, `remaining` — regular lessons left, `null` without an end,
  `title`, group, `nextStartsAt`); `lessons[]` — the rest with `kind` `ONE_OFF`, `CANCELLED`,
  `MOVED` (`originalStartsAt`) or `CHANGED`.
- **Guardian** (`GuardianScheduleController`): `/api/guardian/students/{studentId}/schedule/`
  `settings`, `summary`, `lessons`, `lessons/{lessonId}`, `lessons/{id}/plan[/textbooks/{id}]`,
  `history`, and on the child's behalf `busy`, `free-times`, `POST lessons/{lessonId}/requests`,
  `GET requests` (the child's latest, whoever sent them), `DELETE requests/{requestId}` — the same
  services after `GuardianAccess.require`; a lesson or request not the child's → 404. Own feed
  `/api/guardian/schedule/feed` (GET / POST / DELETE, keyed by the guardian's id).
- **Bot** (`schedule/chat`): schedule, mark lessons, answer requests (teacher); lesson change, my
  requests (student); «Расписание детей» (`schedule.family`, no join button) and the same lesson
  change for a guardian (several children — «Для кого?» first, each step rechecks the child). After
  «Проведено» the mark dialog offers «Записать итоги» / «Пропустить»: the next text (≤ 4000) is
  saved by `updateSummary`, the bot confirms and the dialog ends. Marking is audited at once
  (`AuditLog.bot`), the summary as `lesson-summary-written`; a changed or refused lesson ends with a
  short «не получилось».

## Frontend

`features/schedule/`: `teacher/` (calendar — FullCalendar, lesson dialog, off-time, requests),
`student/` (week / month calendar with a supporting pane; compact agenda with week / day navigation;
lesson bottom sheet on compact, centred `tb-dialog` from medium), `ui/` (lesson actions,
`lesson-card.ts`), `home/` widgets, `schedule-labels.ts`. The time zone,
`teacher/google-calendar-panel.ts` and `ui/calendar-feed-panel.ts` live in Settings «Занятия»
(`/teacher/settings/lessons`).

- The calendar styles (FullCalendar's skeleton and classic theme, then `ui/schedule-calendar.scss`)
  are the `calendar` style bundle, loaded by the two schedule routes (`withStyleBundle`), not the
  initial CSS.
- A new lesson takes the default topic of the chosen student or group as its title unless the
  teacher typed one (`teacher/lesson-owner.ts` `followDefaultTopic`); the form also has the topic.
- Dragging a lesson does not save it: it waits at the new time with «Перенести» / «Отменить
  перенос»; only «Перенести» sends the edit. These controls stay clickable when overlapping lessons
  narrow the card.
- Missed lessons in the calendar use `error-container` / `on-error-container`; status tags outside
  it keep the warning style.
- **Lesson card** ([ADR-0050](../adr/0050-one-dialog-model.md)): the teacher's
  `teacher/lesson-details-dialog.ts` and the student's sheet share `ui/lesson-card.ts` in
  `<tb-dialog kind="sheet">`. A past one-student lesson has «Итог» — toggle «Проведено | Пропуск»
  that saves at once (`PUT` / `DELETE …/outcome`; pressing the chosen one removes the mark; a
  failure restores it). No mark asks for confirmation: the snackbar «Отмечено: … · Отменить» (6 s)
  calls the correction with the previous state (`data-access/lesson-mark-undo.ts`). A past group
  lesson has «Отметить посещаемость» (the teacher home opens the same dialog) and «Снять отметку»; a
  cancelled one «Восстановить» (an overlap asks `Confirm.safe`). «Отменить занятие…» and «Удалить…»
  of a series lesson are dialogs with «Только это / Это и следующие» (`teacher/lesson-scope.ts`: the
  count comes from `…/following`); a single lesson is deleted by `Confirm.danger`. The card closes
  first.
