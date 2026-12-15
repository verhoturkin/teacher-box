# homework

Assignments, submissions, review, attachments, bound textbooks, quizzes. Depends on: `shared`,
`identity::api`, `textbooks::api`. Schema `homework`.

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Rules** (lifecycle, materials, bank; start here), **Contract** (`homework::api`), **Data** (with
quizzes), **REST**, **Frontend**.

## Rules

- An **assignment** is given to one or more students; each student gets a **task** with status
  `ASSIGNED → SUBMITTED → RETURNED («На доработке») / ACCEPTED («Принято»)`; a returned task can be
  re-submitted. A **submission** is one attempt (UI: «ответ»), the whole handed-in work is «работа».
- No kinds ([ADR-0041](../adr/0041-homework-without-kinds-board-link.md)): every assignment is a
  Markdown text with textbooks, files, videos and questions, answered with a text and / or files
  (`POST /api/me/homework/tasks/{id}/submissions`).
- **Board:** `assignments.board_id` — a UUID only (`homework` does not know `boards`);
  `PUT /api/teacher/homework/assignments/{id}/board {boardId}` (`null` forgets it) changes no
  version. `boardId` is in `AssignmentDetails`, `AssignmentSummary` and the student's
  `AssignmentInfo`.
- **List:** `AssignmentSummary` carries `studentIds` (the client filters by student or group; paging
  of «Готовые» is client-side), counts of `textbooks`, `files`, `questions`, `videos` (grouped
  queries, one per kind). `ReviewQueueItem` carries `quizScore` / `quizMax` of the best submitted
  attempt (`null` without a quiz).
- **Videos by link** ([ADR-0047](../adr/0047-video-links-and-transcripts.md)): up to 5 per
  assignment, sent as `videos [{url, title?, transcript?, transcriptShown}]` in create / update —
  the list replaces the old one, an update without it keeps them. Parsing is
  `textbooks::api.VideoLink` (YouTube, Rutube, VK Video; any other http(s) link is `OTHER` — a link,
  no player; not http(s) — `video.link-invalid`, over 5 — `video.too-many`); captions and
  transcripts endpoints live in `textbooks` ([textbooks.md](textbooks.md)). Transcript — lines
  `[m:ss] text`, up to 100 000 characters; `AssignmentDetails.videos` has every transcript, the
  student's `AssignmentInfo.videos` only those with `transcriptShown`. CSP `frame-src`:
  `youtube-nocookie.com`, `rutube.ru`, `vkvideo.ru`.
- **Due soon:** `DueSoonReminder` publishes `HomeworkDueSoon` once per unfinished task within the
  teacher's window (`DueSoonWindow`, read per run, 24 h by default):
  `GET/PUT /api/teacher/homework/settings` (`dueSoonMinutes` 60–4320, else 422
  `homework.settings-due-soon-invalid`).
- **Attachments** of assignments and submissions — `FileStorage` namespace `homework`; limits
  `TEACHERBOX_HOMEWORK_MAX_FILE_SIZE`, `MAX_FILES_PER_UPLOAD` — administrator settings, read on
  every upload by `AttachmentService.limits()`; a file never exceeds the 25 MB request ceiling.
- Review queue for the teacher; AI drafts come from the `ai` module from texts the frontend passes —
  `homework` does not know `ai`.
- **Textbooks** ([ADR-0033](../adr/0033-textbooks.md)): bound with pages (`1-3, 7`, checked against
  the page count by `textbooks::api.PageRanges`) or whole (blank); binding again changes the pages.
  `AssignmentDetails.textbooks` / `AssignmentInfo.textbooks` (`BoundTextbookView`: kind, title,
  course, format, page count, pages) skip deleted textbooks. The student downloads the bound pages:
  a PDF cut to them (`Textbooks.content`), any other file or a whole binding — the whole file
  (`Textbooks.file`); a textbook not bound to the task — 404 `homework.textbook-not-found`.
- **Delete** (`AssignmentService.delete`): removes the files of the assignment and its answers, the
  answers, tasks and the assignment; bound textbooks go by cascade. No event: sent notifications
  stay, their link leads to «not found».
- **Draft students:** `PUT /api/teacher/homework/assignments/{id}/draft-students {studentIds}`
  (`assignment_draft_students`) remembers whom a draft is for; no task, no event, students never see
  it; unknown student → 404 `student.not-found`. `AssignmentDetails.draftStudentIds` returns them;
  `assign` drops those who got a task.
- **Course** ([ADR-0071](../adr/0071-courses-lesson-plans-and-bank.md)): `assignments.course_id` (a
  UUID) — `courseId` in create and update (`null` — none; update always sends it), checked through
  `textbooks::api.Courses` when it changes (404 `assignment.course-not-found`); in
  `AssignmentDetails` and `AssignmentSummary`; a copy keeps it. `CourseListener` clears it on
  `CourseDeleted` (no new version; idempotent). A bound textbook shows its `courseName`.
- **Copy** (`POST …/assignments/{id}/copy`, 201): a new draft «<title> (копия)» (title cut to 200)
  with text, course, files (new `FileStorage` keys), bound textbooks and videos with transcripts; no
  students, deadline or board.
- **Bank** (ADR-0071): `assignments.bank`, `assignments.source_id`. A bank item is content only: no
  tasks, deadline (`dueAt` dropped), board or draft students — giving it out, create with
  `bank: true` and `studentIds`, draft students and a board answer 409 `homework.bank-item`.
  `POST assignments` with `bank: true` makes one. The first «Выдать» (first tasks, by create with
  `studentIds` or `POST …/students`) of a working assignment without `source_id` saves its original
  into the bank — text, course, quiz settings and questions, files (new keys), textbooks, videos —
  and sets `source_id` without a new version. `POST assignments/{id}/bank`: no original (never saved
  or deleted) — a new one; else the original takes this assignment's content and materials (files
  replaced by new copies); a bank item — 409 `homework.bank-item`. `POST assignments/{id}/use
  {studentIds}` (201): a working draft with the same title and materials, `source_id` = the bank
  item, the students as draft students (unknown — 404 `student.not-found`); its «Выдать» saves
  nothing; a working assignment — 409 `homework.not-in-bank`. Deleting an original keeps its copies
  (`source_id` → null). A copy of a bank item stays in the bank, without a source. `GET assignments`
  lists working assignments, `?bank=true` bank items; `bank`, `sourceId` and `uses` (working
  assignments with this `source_id`) are in `AssignmentSummary` and `AssignmentDetails`.
- A student sees only own tasks and attachments (403/404 tests).
- The teacher's assignment view gives each `TaskSummary` an `answerPreview` (first 200 characters of
  the latest answer, whitespace collapsed, `…` when cut), `answerFiles` and the best finished quiz
  attempt (`quizScore` / `quizMax`); students never get this view.

## Contract (`homework::api`)

Events: `HomeworkAssigned`, `HomeworkSubmitted`, `HomeworkReviewed`, `HomeworkDueSoon`,
`HomeworkReminderRequested`.

**Notices** (`notices/`, [ADR-0061](../adr/0061-modules-write-their-notifications.md)):
`HomeworkNotices` listens to these events synchronously (`@EventListener`, in the publishing
transaction) and publishes `shared.notice.NoticeRequested` with texts in every language
(`HomeworkNoticeTexts`) and a `HomeworkNoticeKind`: to the student — a new task, «Скоро срок сдачи»,
the teacher's reminder (`HOMEWORK_REMINDER`, with the due date) and the review, link
`/cabinet/homework/<task>`; to the teacher — a submission, link `/teacher/homework/tasks/<task>`.
Deadlines in the instance time zone.

`POST /api/teacher/homework/assignments/{id}/students/{studentId}/remind` publishes
`HomeworkReminderRequested` for an `ASSIGNED` or `RETURNED` task; otherwise 422
`task.not-remindable`, unknown task 404, a second one within an hour 409 `task.reminded-recently`
(in memory: a restart forgets it). Teacher only.

`Assignments` (for `schedule`): `find(ids)` → `AssignmentSummary (id, title, dueAt, courseId, bank,
studentIds)` in the order of the ids, deleted ones skipped; `checkLinkable(id)` — 404
`assignment.not-found`, a bank item 409 `homework.bank-item`.

`HomeworkJournal.ofStudent(studentId, from, to)` (for `ai`,
[ADR-0072](../adr/0072-ai-reads-the-period-journal.md); `HomeworkSummaryService`) — tasks given
(`assigned_at`) on the days `[from, to]` of the instance time zone, oldest first, as `JournalTask`
(task and assignment ids, title, given, due, `Status`, handed in, reviewed, grade, review comment;
`handedInOnTime()` — by the deadline or without one); unknown student — none; `to` before `from` —
422 `homework.range-invalid`.

`AssignmentFiles.file(assignmentId, attachmentId)` (for `ai`,
[ADR-0039](../adr/0039-ai-reads-homework-sources.md)): a file of the assignment's materials — name,
type, size, content; another assignment's file — 404 `file.not-found`.

## Data

`assignments` (`course_id`, `bank`, `source_id` → `assignments` on delete set null), `tasks`,
`submissions`, `attachments`, `assignment_textbooks` (textbook, pages), `assignment_videos`
(position, url, provider, video ID, start, title, transcript, shown; cascade),
`assignment_draft_students` (cascade), `settings` (one row: `due_soon_window`).

**Quizzes** ([ADR-0052](../adr/0052-auto-checked-quizzes.md), `domain/quiz/`):
`assignment_questions` (position, type, text, `options` and `answer` as JSON by type, points,
explanation), `quiz_attempts` (task, start, submit, score), `quiz_answers` (attempt, question,
answer, verdict, points, overridden); `assignments.quiz_reveal` (`AFTER_SUBMIT` / `AFTER_DUE` /
`NEVER`) and `quiz_attempts` (null = unlimited). Six question types, sealed `Question` with a pure
`check(Answer)`; limits: 50 questions, 2–10 options / pairs / items, 1–100 points.

- Teacher: create / update take `questions [{id?, type, text, points?, explanation?, options,
  correct, accepted, value, tolerance, pairs}]` (update without `questions` keeps them; a list
  replaces them; copy makes new ids), `quizReveal` and `quizAttempts` (0 = unlimited, absent = keep
  / default 1); details return the same with the key. Errors `homework.quiz-*` (422); the list is
  frozen once any student started an attempt (`homework.quiz-started`; text and settings stay
  editable).
- Drafts ([ADR-0054](../adr/0054-incomplete-questions-in-drafts.md)): an assignment without tasks
  keeps questions as typed (`QuestionDraft`; only lengths, counts, points and duplicate ids are
  refused at once); type rules run when it is given out — create with `studentIds`,
  `POST …/students`, a question update of a given assignment — and answer 422
  `homework.quiz-incomplete` with `questions [{number, code}]` (number from 1, first broken rule);
  nothing is saved.
- Student (`QuizService`, `/api/me/homework/tasks/{id}/quiz`): `GET` (questions without the key;
  options / items / the right column of a matching shuffled by stable ids seeded with the open
  attempt; attempts used / left, `canStart`, best attempt), `POST …/attempts` (returns the open
  attempt if any; `homework.quiz-no-attempts-left`), `PUT …/attempts/{a}/answers/{q}` (autosave; one
  `AnswerInput` shape), `POST …/attempts/{a}/submit` (score = sum of points; an untouched ordering
  is answered in the shown order). The score is always shown; `results` (key, explanation, answer
  and verdict of the best attempt) only when the reveal rule allows: `AFTER_SUBMIT` — after a
  submitted attempt, `AFTER_DUE` — after `dueAt` (never without one), `NEVER`. Attempts are refused
  once the task is submitted / accepted (`homework.quiz-closed`); an overdue task still takes them.
  «Сдать» submits the open attempt; with questions, no text and no files it creates no submission
  row (a quiz alone is an answer).
- Review: `GET /api/teacher/homework/tasks/{id}` carries `quiz` (never in the student's task): the
  best attempt (most points, earliest on a tie) with each question, key, answer, verdict,
  `overridden`, and `suggestedGrade` «N из M» (the teacher still types the grade).
  `PUT /api/teacher/homework/tasks/{id}/quiz/answers/{questionId}` `{correct}` overrides one answer
  of the best attempt (points = the question's or 0) and recomputes the score; a skipped question
  can be credited (an empty answer row is saved, still read as blank).
  `GET assignments/{id}/quiz/stats` — per question, how many students with a submitted attempt got
  it wrong in their best one.

## REST

`/api/teacher/homework/**`: assignments (the list has the names of each one's students;
`?bank=true` — the bank), `DELETE assignments/{id}`, `POST assignments/{id}/copy|bank`,
`POST assignments/{id}/use {studentIds}`, students, attachments, `PUT assignments/{id}/board`,
`POST assignments/{id}/textbooks {textbookId, pages}`,
`DELETE assignments/{id}/textbooks/{textbookId}`, `tasks/{id}/review`, `review-queue`;

- `GET journal?from&to&who` (`yyyy-MM-dd`, whole days of the instance time zone, both included;
  `who` — a group or a student, none: every student with a task on these assignments): assignments
  due in the range as columns, current students as rows, one cell per column — `ACCEPTED`
  (+ `grade`), `TO_REVIEW` (+ best quiz score), `RETURNED`, `OVERDUE` (+ `overdueDays`), `WAITING`
  or `NOT_ASSIGNED` (no `taskId`) — with `handedIn` (accepted + to review) and `given` per row;
- `summary` — review counters, `weekAssigned` (assignments given to current students) and
  `weekOnTime` (works handed in by the due date), both in the current Monday–Sunday week of the
  instance time zone;
- `GET students/{studentId}/tasks` — the student's tasks as the student's list shows them (unknown
  student — none); `GET students/{studentId}/report?from&to` — the homework journal of `[from, to]`
  with counts `assigned`, `submitted`, `onTime`, `late`, `accepted`, `returned` (current status) and
  `tasks`; unknown student — zeros.

`/api/me/homework/**`: tasks, submissions, attachments, `tasks/{taskId}/textbooks/{textbookId}`,
summary, `limits`.

Guardian (`GuardianHomeworkController`): `/api/guardian/students/{studentId}/homework` (list),
`summary`, `tasks/{taskId}` (texts, answers, grade, comment), `tasks/{taskId}/quiz` (as the child
sees it — the key only as the reveal rule allows), `attachments/{attachmentId}`,
`tasks/{taskId}/textbooks/{textbookId}` — the same services as `/api/me/homework` after
`GuardianAccess.require`. Read-only: no submissions, attempts or `limits`.

## Frontend

`features/homework/`: `teacher/` (list, assignment page, editor), `student/` (my tasks, task page),
`ui/`, `home/` widgets, `homework-labels.ts`. Routes `/teacher/homework/**`, `/cabinet/homework/**`;
layouts — `docs/screens.md`.

- **Routing:** `/teacher/homework`, `/teacher/homework/tasks/:taskId` and
  `/teacher/homework/:assignmentId` are one route (`homeworkMatcher` in `app.routes.ts`); the page
  shows the list, the work or the assignment, never side by side; «back» leads to the list. The
  pages reload when the id changes and emit `changed` (reviewed, given out, deleted), so the list
  rereads.
- **List** (`teacher/assignments-page.ts`): full width — the review strip («Ждут проверки», up to
  three works of `review-queue`), one toolbar (search by title or student, «Кому», «Активные ·
  Черновики · Готовые» with counts), the table grouped by `deadline-groups.ts` (cards on a phone).
- **Editor** (`teacher/assignment-editor-page.ts`, `/teacher/homework/new`, `…/:id/edit`,
  `canLeaveGuard`): one Markdown field with «Текст / Просмотр»; its first line is the title
  (`titleOf`: Markdown stripped, at most 200 characters); empty sections (textbooks, videos,
  questions, board) hide behind assist chips; recipients via `tb-member-picker`; the due date
  defaults to the start of the earliest lesson of the chosen students within 60 days
  (`teacher/next-lesson.ts` over the route's `upcomingLessons` — `homework` does not import
  `schedule`, ADR-0058). Textbooks and files only for a new assignment (a saved one changes them on
  its page). A new assignment is created without students, gets its materials, then is given out —
  the notice goes with the materials in place; a failed material leaves it saved with an error
  toast. «… и поместить на доску» saves, then opens `ToBoardDialog` (`teacher/assignment-board.ts`);
  `placed` → `PUT …/board`. Opening `/teacher/homework/new?textbook=<id>&pages=…` (from the PDF
  viewer) pre-attaches the textbook with pages parsed via `parsePages`.
- **AI pane:** from expanded width on the right, sharing the width equally; compact / medium — a
  modal right drawer with focus return. `HomeworkAiState` is scoped to the editor, so requests,
  sources, draft and generation survive closing the pane. Applying a draft needs Insert / Replace;
  closing the AI never changes authored text.
- **Assignment page:** «На доску» (enabled with a text, a picture file or a textbook page) also
  remembers the board, «Открыть доску» when there is one, «Удалить…» (danger confirmation);
  materials in `ui/attachment-list.ts` (`openable` — `MaterialOpener` opens a PDF or a picture in a
  tab); «Ученики» with «Добавить» → `teacher/assign-more-dialog.ts`. «На доску» frame «<title> ·
  dd.MM.yyyy»; pictures — png / jpeg / webp / gif files, then bound textbook pages (a whole PDF from
  page 1, an image — itself, a document — none), at most 30.
- **Textbooks:** `ui/textbook-list.ts` + `teacher/material-opener.ts`: the student's tap opens the
  bound pages in a new tab, download as `boundTextbookFilename`; the teacher's tap opens a bound PDF
  in `/teacher/textbooks/:id?page=N` at its first bound page (in-app on the assignment page, in a
  new tab from the editor), images in a new tab and documents saved; `BindTextbookDialog`
  (`@features/textbooks/parts`) offers «Выбрать визуально» (`PagePickerDialog`) beside the pages
  field, checked by `parsePages`.
- **Review** (`task-review-page.ts`): «student · срок · status · попытка N», «Открыть на доске»,
  collapsible «Задание», «Ответ ученика», «Проверка» (below extra-large — a form; from extra-large —
  the side sheet; on a phone (< 600) the M3 floating toolbar with the comment, draft and grade in a
  bottom sheet and the bottom bar hidden: `RailState.bottomBarHidden`, `ReviewSheet [compact]`).
  Blocks lie on the pane's surface under uppercase labels, no cards.
- **Student:** `student/my-task-list.ts` («Активные» / «Выполненные», search, pages of 10);
  `my-task-page.ts` shows «Перейти на доску» (`MyBoardButton`) when the assignment has a board of
  theirs. The unsent answer text lives in `localStorage` as `tb.homework.draft.<taskId>` (written on
  each change, cleared on «Сдать» or an empty text, never restored into accepted work); files are
  not kept.
- **Voice answers:** `ui/voice-player.ts` — one pill (play / pause, seekable bar, «0:04 / 0:12»;
  hidden `<audio>`, a webm without duration is measured by one seek to its end).
  `ui/voice-recorder.ts` (only with `MediaRecorder`): record → listen → send with the files as
  `голос HH-mm.webm` (Safari `.m4a`, Firefox may give `.ogg`); a denied microphone shows a hint.
  `tb-attachment-list` with an `audio` loader shows a sound file as the same pill.
- **Quizzes:** the editor's «Вопросы» card (`teacher/question-section.ts`; locked with a message
  once a student started; server errors in one message above the questions). The student's
  `student/quiz-section.ts` card and `student/quiz-player.ts` — full screen on every width, one
  question, «Назад · Дальше», matching by a select per left part, ordering by arrow buttons (no
  drag-only interaction), autosave on change, blur and moving on; «Завершить тест» asks only when
  questions are skipped. The teacher's preview reuses the player; `teacher/quiz-review.ts` on the
  review page. E2E: `e2e/tests/homework/quiz.spec.ts`.
- **Videos:** `teacher/video-section.ts` (sent whole with `videos`): tiles with a preview (YouTube's
  `i.ytimg.com/vi/<id>/mqdefault.jpg`, CSP `img-src https:`; others show the source icon), name,
  source and transcript tags; reorder by CDK drag or arrow keys; one link field (`parseVideoLink`)
  adds a tile, hidden at 5. «Настроить» — a `tb-dialog kind="form"` (a phone: full screen) «Видео N
  из M»: player, «Название», transcript as timed lines (`transcriptLines`; on YouTube a time
  restarts the player via `?start=`) or a text area, chips «Субтитры YouTube» (one track at once,
  asking before replacing; several — a menu by `Intl.DisplayNames`) and «Из файла» (.srt / .vtt →
  `subtitlesToTranscript`, `[m:ss]` paragraphs of ~30 s), «Показывать расшифровку ученику», «Убрать
  видео». Videos with a transcript are «Видео: <name>» in «Опереться на». `ui/video-player.ts` — a
  16:9 `iframe` built only from checked IDs (`embedUrl`), else a link card.
