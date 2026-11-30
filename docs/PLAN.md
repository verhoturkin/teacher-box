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

## v1.0.0

Goals: the first release for other teachers. Close the 0.x leftovers, bound what grows without
end, make backups small, verified and encrypted off the server, start the migration history anew
(no installations yet), shrink the docs to what is true and needed, prove a clean install, a
restore on another server and the load of a large instance, and promise what stays stable in 1.x.

New ADRs: retention of notices and AI requests; backup format 2 (files kept once, checksums, trial
restore, encryption of off-server copies); stability of 1.x (upgrade from any 1.x, backup format,
public `TEACHERBOX_*` variables).

Order: code and schema changes first (471–474), so they land in the new `V1` scripts (475); the
docs are cut after the code settles (476); the checks run on the finished product (477–479).

### 471. Backlog leftovers

- [ ] 471.1 **F** Live check of everything marked "not checked live" in the Backlog (courses dialog,
  «Что прошли» card, AI panes of the plan, favicon / apple-touch icon, «Позвать», tab ripple) —
  *simple*
- [ ] 471.2 **B** A deactivated student who stays in a group is not put into lessons a group series
  generates later (`ScheduleDirectory.membersOf`); test — *complex*
- [ ] 471.3 **F** Student card actions fit a 375 px phone; toolbar → calendar gap and `.tb-ops`
  margins become the parent's `gap` — *simple*

### 472. Legacy settings

- [ ] 472.1 **B** Remove the one-time import of old variables
  (`shared.settings.TeacherSettingsImport`, `platform.settings.EnvImport`, the modules'
  `*SettingsImport`) and variables that are no longer read; `.env.example`, wiki — *complex*

### 473. Retention

Only what grows without end and is not accounting: payments, attendance and lessons stay forever.

- [ ] 473.1 ADR of retention: read inbox notices older than a year, AI requests older than 12
  months (fixed periods, no settings unless the ADR finds a reason) — *simple*
- [ ] 473.2 **B** `notifications`: a nightly `ZonedJob` deletes read notices older than the period
  (`InboxRepository`, an index on the read time); unread ones stay; test — *simple*
- [ ] 473.3 **B** `ai`: monthly totals per feature and model (requests, tokens, cost) kept in a new
  table before `ai.requests` rows older than the period are deleted; `AiUsage` reads the totals and
  the rows left, so the usage page shows the same numbers; `AiDataReset` erases the new table;
  tests — *complex*
- [ ] 473.4 `operations.md` (what is kept and how long), wiki, help — *simple*

### 474. Backups: format 2

Today each archive holds the SQL dump and the whole `files/` (textbooks, homework attachments,
board images): up to 15 copies of the same files on the server and 3 more in Google Drive. Nothing
checks that a copy restores, and Drive copies hold students' personal data in the clear. One
format change for all of it (`BackupArchive.FORMAT` = 2).

- [ ] 474.1 ADR of format 2: the file store, the manifest, verification, encryption; how a copy
  downloaded for a move to another server stays self-contained — *complex*
- [ ] 474.2 **B** Files once: stored files never change, so backups keep each one once in a
  content-addressed store next to the archives (`<sha256>`); the archive holds the dump and a
  manifest of files with hashes; a file leaves the store when no kept archive lists it; Drive
  uploads only the files it lacks; a downloaded copy stays one full archive; restore reads both
  forms (`BackupService`, `RestoreService`, `drive/`); tests — *complex*
- [ ] 474.3 **B** Checksums and trial restore: SHA-256 of the dump and of every file in the
  manifest; after each backup and before a restore — check the hashes and run the dump
  (`RUNSCRIPT`) into a separate throw-away H2 database (a temp file rather than memory, so a large
  dump does not fill the heap); a failed check marks the copy broken, notifies the teacher and the
  administrator (`BackupFailures`, `NoticeRequested`) and refuses to restore it; tests with a
  damaged archive — *complex*
- [ ] 474.4 **B** Encryption of the copies that leave the server (Drive; the download too if the
  ADR says so): AES-256-GCM from the JDK or age — the ADR picks, no dependency without need; the
  key is deployment-only (skill `new-setting`, `.env.example`); without it Drive upload is refused
  with a clear message; restoring an encrypted copy needs the key; wiki: a lost key means lost
  copies — *complex*
- [ ] 474.5 **B** `RestoreService.check` refuses a backup of format 1 with `backup.older-version`
  (texts in every language, test); recompute «Место на сервере» and «Место в Google Диске» in
  `operations.md` — *simple*

### 475. Migration history restart

- [ ] 475.1 **B** One `V1__create_<module>_schema.sql` per module, the schema equal to the result of
  the current scripts (compare `SCRIPT NODATA` dumps before / after, seed rows included); update the
  migrations rule in `backend/AGENTS.md` — *complex*
- [ ] 475.2 **D** Recreate the dev instance and the teacher's check instance from scratch (by hand,
  after the teacher saves what they need) — *simple*

### 476. Docs audit

Today 134 Markdown files, ~1.1 MB outside `docs/archive/`; the largest: `design-system.md`
(~100 KB), `operations.md` (~41 KB), `modules/homework.md`, `modules/schedule.md`.

- [ ] 476.1 Inventory: each doc — still true? still read by someone (§2 of `AGENTS.md`)? duplicated
  elsewhere? A table of delete / merge / shorten in the PR, no edits yet — *complex*
- [ ] 476.2 Delete or archive what is obsolete (`docs/notes/`, stale `sketches/`, `previews/`,
  `screens/`, superseded roadmap items); fix links to them — *simple*
- [ ] 476.3 Shorten `design-system.md` and `operations.md`: rules over history, no repetition of the
  code or ADRs, a section per question — *complex*
- [ ] 476.4 Shorten `docs/modules/*.md`, `glossary.md`, `agent-environment.md`, the nested
  `AGENTS.md` the same way; ADRs stay as written, only `adr/README.md` rows are tightened —
  *complex*
- [ ] 476.5 Wiki for a newcomer: «Установка», «Обновление», «Резервная копия» read end to end on a
  clean machine; README — *simple*

### 477. Clean install and restore

- [ ] 477.1 **D** Clean machine: installer → compose → teacher's first sign-in → invite → lesson →
  payment → backup (Drive, encrypted) → restore on another server from Drive and from a downloaded
  copy; fix what breaks; a note of the run in the PR — *complex*
- [ ] 477.2 **B** Upgrade test: the database of the previous release + new migrations start (base
  for every 1.x) — *complex*

### 478. Load testing

No hardware minimum is written down yet and nothing was measured under load. Tool — k6 in a
container (no new npm dependency), scripts in `load/`.

- [ ] 478.1 Plan in the PR: the profile of a large instance (one teacher, ~200 students, two years
  of lessons, payments, homework and boards); scenarios — evening peak of cabinets and the
  schedule, homework submissions with files, a group board (`boards/live`, 10–15 participants per
  room), a reminder burst to all students' messengers and web push, a backup with its trial
  restore and a restore under load, the nightly retention jobs, a LiveKit call (CPU per
  participant); targets — p95 < 500 ms for reads, no 5xx, flat memory over an hour; limits of the
  target server (compose `cpus` / `mem_limit`) — *complex*
- [ ] 478.2 **B** Seed generator of the large instance (dev profile or a script against the API,
  never in production code paths) and the k6 scripts per scenario — *complex*
- [ ] 478.3 Run on the target limits, a report (p50 / p95 / errors / CPU / memory / backup time and
  size, the size of 15 kept copies) in the PR; fix the bottlenecks found (indexes, N+1, pool and
  heap sizes) with tests — *complex*
- [ ] 478.4 Minimum and recommended server and disk in wiki «Установка» and `operations.md` from
  the measured numbers; `./scripts/verify.sh` stays without load tests (run by hand before a
  release) — *simple*

### 479. Security review

- [ ] 479.1 `/security-review` of the branch and a pass over §4.3: every student-data endpoint
  checks the owner and has a guardian decision, `EndpointRolesTest` complete, no personal data in
  logs, the backup key never logged or shown — *complex*

### 480. Release 1.0.0

- [ ] 480.1 ADR of 1.x stability (above) — *simple*
- [ ] 480.2 Release by skill `release`: help, E2E, CHANGELOG summary of 1.0.0, version — *simple*

## Backlog

Feature proposals with detailed plans (progress report, packages, invoices, parents, quizzes,
self-booking, calls, spaced repetition) — [`roadmap/`](roadmap/README.md); move one here as a
release when the teacher picks it.

Left from 0.62.4 (471): the e2e suite was only type-checked, not run.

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
