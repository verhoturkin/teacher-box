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

## v1.0.0

Goals: the first release for other teachers. Close the 0.x leftovers, bound what grows without
end, make backups small, verified and encrypted off the server, start the migration history anew
(no installations yet), shrink the docs to what is true and needed, prove a clean install, a
restore on another server and the load of a large instance, and promise what stays stable in 1.x.

New ADRs: retention of notices and AI requests; backup format 2 (files kept once, checksums, trial
restore, encryption of off-server copies); stability of 1.x (upgrade from any 1.x, backup format,
public `TEACHERBOX_*` variables).

Order: code and schema changes first (472–475), so they land in the new `V1` scripts (476); the
docs are cut after the code settles (477); the checks run on the finished product (478–481).

### 472. Backlog leftovers

- [x] 472.1 **F** Live check of everything marked "not checked live" in the Backlog (courses dialog,
  «Что прошли» card, AI panes of the plan, favicon / apple-touch icon, «Позвать», tab ripple) and
  one full run of the e2e suite (only type-checked since 0.62.2) — *simple*
- [x] 472.2 **B** A deactivated student who stays in a group is not put into lessons a group series
  generates later (`ScheduleDirectory.membersOf`); test — *complex*
- [x] 472.3 **F** Student card actions fit a 375 px phone; toolbar → calendar gap and `.tb-ops`
  margins become the parent's `gap` — *simple*

### 473. Legacy settings and compatibility code

- [x] 473.1 **B** Remove the one-time import of old variables
  (`shared.settings.TeacherSettingsImport`, `platform.settings.EnvImport`, the modules'
  `*SettingsImport`) and variables that are no longer read; `.env.example`, wiki — *complex*
- [x] 473.2 **B** **F** Remove the code kept only for older versions: the `@Deprecated`
  `schedule.api.SeriesScheduled` / `SeriesStopped` (publications queued before 0.29.0) and their
  listeners; the redirects of old addresses in `app.routes.ts` (teacher `groups`,
  `homework/review`, `billing/students/:studentId`, `calls`, `settings/account`, `ai`, `boards`,
  `textbooks`, the old bot / messenger links; admin `events`, `settings/:section`, `diagnostics`;
  cabinet `boards`, `textbooks`) and their specs, after checking that no server text, help article
  or `Portal.link` still builds one of them; the `?notifications=` link handling in
  `core/layout/shell.ts`; the "legacy tombstones" branch of `boards.application.SceneRetention` if
  it serves only scenes saved before deletions were recorded — *simple*

### 474. Retention

Only what grows without end and is not accounting: payments, attendance and lessons stay forever.

- [x] 474.1 ADR of retention: read inbox notices older than a year, AI requests older than 12
  months (fixed periods, no settings unless the ADR finds a reason) — *simple*
- [x] 474.2 **B** `notifications`: a nightly `ZonedJob` deletes read notices older than the period
  (`InboxRepository.deleteReadBefore` with its deliveries, `NotificationsHousekeeping`; an index on
  `read_at` in `notifications/V1`); unread ones stay; test — *simple*
- [x] 474.3 **B** `ai`: monthly totals per feature and model (requests, tokens; the log has no cost)
  kept in a new table `ai.usage_months` before `ai.requests` rows of whole months older than the
  period are deleted (a nightly `ZonedJob`); `AiUsage` reads the totals and
  the rows left, so the usage page shows the same numbers; `AiDataReset` erases the new table;
  tests — *complex*
- [x] 474.4 `operations.md` (what is kept and how long), wiki, help — *simple*

### 475. Backups: format 2

Today each archive holds the SQL dump and the whole `files/` (textbooks, homework attachments,
board images): up to 15 copies of the same files on the server and 3 more in Google Drive. Nothing
checks that a copy restores, and Drive copies hold students' personal data in the clear. One
format change for all of it (`BackupArchive.FORMAT` = 2).

- [x] 475.1 ADR of format 2: the file store, the manifest, verification, encryption; how a copy
  downloaded for a move to another server stays self-contained (ADR-0075) — *complex*
- [x] 475.2 **B** Files once (ADR-0075 §1): `backups/blobs/<sha256>`, written before the archive;
  the archive holds `database.sql` and `checksums.sha256`; garbage collection of blobs no copy in
  `backups/` or archive in `restore/` lists; `backup.no-space` counts the new files; the download
  streams the full form (`files/` inside); `PendingRestore` takes a file from the archive or the
  store; Drive uploads the full form until 475.4 (`BackupArchive`, `BackupService`,
  `BackupController`, `PendingRestore`, `RestoreService`); tests — *complex*
- [x] 475.3 **B** Verification (ADR-0075 §3): after each backup check the hashes and run the dump
  (`RUNSCRIPT`) into a throw-away H2 file in `backups/.check/`; before a restore and on a copy
  taken from Drive — the hashes; a failure marks the copy `<name>.broken` (shown in the teacher's
  and the administrator's lists, not uploaded, not restorable), deletes a damaged blob and notifies
  the teacher (`BackupFailures`); tests with a damaged archive — *complex*
- [x] 475.4 **B** Drive in format 2 and encryption (ADR-0075 §2, §4): AES-256-GCM from the JDK in
  64 KiB segments; `TEACHERBOX_BACKUP_KEY` deployment-only (skill `new-setting`, `.env.example`);
  Drive holds `<archive>.zip.enc` and `blobs/<sha256>.<key id>`, uploads only missing blobs,
  deletes blobs no kept Drive copy lists, a copy taken back fetches missing blobs; without the key
  upload is refused (`backup.no-key`), a wrong key — `backup.wrong-key`; the download stays plain;
  wiki: a lost key means lost Drive copies — *complex*
- [x] 475.5 **B** `RestoreService.check` refuses a backup of format 1 with `backup.older-version`
  (texts in every language, test); recompute «Место на сервере» and «Место в Google Диске» in
  `operations.md` — *simple*

- [x] 475.6 **D** The backup key without manual steps: `scripts/install.sh` generates
  `TEACHERBOX_BACKUP_KEY` like the LiveKit secret (also when `.env` exists without it), asks for
  the key of the old server first (Enter — a new one) and prints it at the end with «сохраните в
  менеджере паролей»; `teacherbox backup-key` prints it again; `.env.example`, wiki «Резервная
  копия», `operations.md` drop the `openssl` step — *simple*

### 476. Migration history restart

- [x] 476.1 **B** One `V1__create_<module>_schema.sql` per module, the schema equal to the result of
  the current scripts (compare `SCRIPT NODATA` dumps before / after, seed rows included); update the
  migrations rule in `backend/AGENTS.md`; full e2e before and after — *complex*
- [x] 476.2 **D** Recreate the dev instance and the teacher's check instance from scratch (by hand,
  after the teacher saves what they need) — *simple* *Local `data/`, `backend/data` and the compose
  volume deleted; the backend starts on an empty database (teacher created, sign-in 200, no
  errors). The teacher's check instance is recreated by the user.*

### 477. Docs audit and the presentation site

Today 147 Markdown files, ~1.27 MB outside `docs/archive/` and the vendored skill; the largest:
`design-system.md` (~100 KB), `operations.md` (~44 KB), `modules/homework.md`, `modules/schedule.md`.

- [x] 477.1 Inventory: each doc — still true? still read by someone (§2 of `AGENTS.md`)? duplicated
  elsewhere? A table of delete / merge / shorten in the PR, no edits yet; also decide on
  `docs/archive/` (git keeps the history), the 0.x entries of `CHANGELOG.md` (one 1.0.0 summary?)
  and marking superseded ADRs in `adr/README.md` — *complex* *The table and decisions are in
  the audit (deleted in 477.5): 147 files, 1.27 MB → ≈142 files, ≈1.07 MB.*
- [x] 477.2 Delete what is obsolete, per the 477.1 audit: `docs/archive/` whole, `docs/notes/`,
  `docs/sketches/`, the loading-indicator preview page (its geometry inputs move to
  `frontend/scripts/loading-geometry/`), `frontend/README.md`, `roadmap/05`, the shipped parts of
  `roadmap/02` and `09`, the 0.x entries of `CHANGELOG.md` (a line pointing to Releases and the
  `v0.*` tags); the release workflow stops archiving (`AGENTS.md` §2/§8/§11, `PLAN.md` «How to
  use», the `release` skill, the `docs-sync` agent, `.ignore`, `agent-environment.md`); every link
  to what went becomes plain text or goes (ADRs, `screens/`, design-system) — *simple*
- [x] 477.3 Shorten `design-system.md` (102 → ≈75 KB: M3 numbers the skill already has and samples
  the gallery shows go, rules and *ours* stay) and `operations.md` (44 → ≈22 KB: backups, restore,
  reset, proxy and the admin page live in the wiki, the 0.47.1 note goes) — *complex*
- [x] 477.4 Shorten `docs/modules/*.md` (169 → ≈118 KB: provenance tags and ADR retelling go),
  `glossary.md`, `e2e/README.md` (migration map and cleanup notes go), the nested `AGENTS.md`;
  `adr/README.md` rows to one line with a uniform status (24 → ≈12 KB); ADRs stay as written —
  *complex*
- [x] 477.5 Wiki for a newcomer: «Установка», «Обновление», «Резервная копия» read end to end on a
  clean machine; README brought up to date for 1.0.0 (features as they are now, install with the
  generated backup key, update, backups in format 2, retention, FAQ, screenshots via
  `scripts/readme-screenshots.mjs`; server requirements get their numbers in 479.5); «Обновление»
  says how a 0.x instance moves to 1.0.0 after the V1 restart and loses the 0.47.1 note; delete
  `docs/docs-audit.md` — *simple*
- [x] 477.6 Design of the presentation site (Russian and English): one page per language — what
  Teacher Box is, for whom, features with screenshots, self-hosting and privacy, install in three
  steps, links to the wiki, releases and the repository; static HTML/CSS in `site/` with no new
  framework, the look of the product (`m3-expressive` skill, the product's tokens and font), a
  language switch, light and dark; texts per `docs/writing.md` — *complex* *`site/index.html`,
  `site/en/index.html`, `site/site.css`, no JS; screenshots moved to `site/screens/` (README and
  the screenshot scripts point there); checked at 375 px and desktop, light and dark.*
- [x] 477.7 **F** Polish the site from 477.6: final screenshots (board and billing, the English
  page with an English-interface set from `scripts/readme-screenshots.mjs`, still one folder),
  the product font (self-hosted or the system fallback), accessibility (contrast, focus rings,
  alt texts), Open Graph tags and a favicon; checked in the built-in browser — *complex*
  *`DEMO_LANG=en` → `site/screens/en/`; Google Sans self-hosted (≈52 KB, OFL); skip link; all
  text pairs ≥ 4.5:1 in both themes; checked at 375 px and 1440 px, light and dark.*
- [x] 477.8 **D** Publish on GitHub Pages: a `pages.yml` workflow (`actions/deploy-pages`) on pushes
  to `main` that touch `site/`; a link from README and the wiki; the Pages source «GitHub Actions»
  is switched on by the user in the repository settings — *simple*
- [x] 477.9 **F** The project's logo on the site: the portal's glyph (`frontend/public/favicon.svg`,
  the app's brand mark in the shell) next to «Teacher Box» in `.brand` of both pages and in the
  hero; one SVG in `site/`, colours from the site's tokens in light and dark — *simple*

### 478. Clean install, update and removal

- [x] 478.1 **D** Clean machine: installer → compose → teacher's first sign-in → invite → lesson →
  payment → backup (Drive, encrypted) → restore on another server from Drive and from a downloaded
  copy; fix what breaks; a note of the run in the PR — *complex*
- [x] 478.2 **B** Upgrade test: the database of the previous release + new migrations start (base
  for every 1.x) — *complex*
- [x] 478.3 **D** Update in `scripts/teacherbox`: `teacherbox update` first shows the running and
  the newest release (and its notes link), says «уже последняя» when there is nothing new, makes a
  backup before pulling, and on a failed start says how to go back (the previous image tag in
  `.env` + `teacherbox update`); `teacherbox update --check` only tells; the utility updates
  itself as today; checked on a Docker-in-Docker «server» like 478.1 from this branch to a newer
  local build; wiki «Обновление» — *complex*
- [x] 478.4 **D** Full removal: `teacherbox uninstall` — after a typed confirmation and an offer
  to save the backups (`teacherbox backups`) and print the backup key — removes the containers,
  volumes and networks (reuses `reset`), the portal's images, the install directory (`.env`,
  `compose.yaml`) and the `teacherbox` command itself; Docker stays; the same check on a
  Docker-in-Docker «server» leaves nothing of the portal (`docker images`, volumes, files); wiki
  «Удаление», README one line — *simple*

### 479. Load testing

No hardware minimum is written down yet and nothing was measured under load. Tool — k6 in a
container (no new npm dependency), scripts in `load/`.

- [x] 479.1 Plan in `load/README.md`: the profile of a large instance (one teacher, ~200 students,
  two years of lessons, payments, homework and boards); scenarios — evening peak of cabinets and the
  schedule, homework submissions with files, a group board (`boards/live`, 10–15 participants per
  room), a reminder burst to all students' messengers and web push, a backup with its trial
  restore and a restore under load, a LiveKit call (CPU per participant); targets — p95 < 500 ms
  for reads, no 5xx, flat memory over an hour; limits of the target server (compose `cpus` /
  `mem_limit`) — *complex* *The nightly retention jobs and the Drive upload were dropped (no load a
  teacher feels; reasons in `load/README.md` §5).*
- [x] 479.2 **B** Per `load/README.md`: `load/compose.load.yaml` (auth rate limit off, Telegram
  mock, `k6` service), `load/lib/api.js`, `load/stats.sh`, the seed `load/seed.js` (k6 against the
  API, never in production code paths; the volume saved for reuse), a `/push/:id` route in
  `e2e/telegram-mock/server.mjs`, and the scripts `peak.js`, `homework.js`, `boards.js`,
  `reminders.js`, `backup.js` with thresholds for the targets; the `lk load-test` command for the
  call; a smoke run of each at 1–2 VUs — *complex*
- [x] 479.3 Run S1–S6 on the default limits and S1/S5 on the minimum candidate (1 CPU, 768m); the
  report `load/report.md` per `load/README.md` §7 (p50 / p95 / errors / CPU / memory / backup time
  and size, the size of 15 kept copies, restore downtime), linked from the PR; fix the bottlenecks
  found (indexes, N+1, pool and heap sizes, the uncached LiveKit calls poll) with tests —
  *complex*
- [x] 479.4 **B** Close the open items of `load/report.md` §6: a new ADR amending ADR-0075 — after a
  backup check only the blobs this copy added (stored ones were checked when written), the full
  check stays before a restore; the backup and restore requests outlive nginx's 180 s; nginx 1 CPU;
  re-run S5a on the default limits and S1/S5a on 2 CPU / 768m and 1 CPU / 768m, update the report
  §4–§7 with a minimum; tests — *complex*
- [x] 479.5 Minimum and recommended server and disk in wiki «Установка» and `operations.md` from
  `load/report.md`; `./scripts/verify.sh` stays without load tests (run by hand before a
  release) — *simple*

### 480. Test suite and CI speed

A faster CI without losing quality: the same coverage gates, lint rules and kinds of tests.

- [x] 480.1 Audit in `docs/test-audit.md` (temporary): time per step of `ci.yml` and
  `./scripts/verify.sh` (the latest CI runs and a local run), the slowest test classes and specs,
  how many Spring contexts the backend tests start and why (different `@MockitoBean`, properties,
  profiles), duplicated cases between unit, integration and E2E, steps that run without need
  (path filters, cache misses, image builds); a ranked list of changes with the expected saving —
  *complex*
- [x] 480.2 **B** **F** Do the changes the audit ranks worth it (shared contexts, merged or
  dropped duplicates, parallel jobs, caches, path filters); the gates stay as they are; before and
  after times in the audit; the note is deleted once its findings are in the code — *complex*

### 481. Security review

- [x] 481.1 `/security-review` of the branch and a pass over §4.3: every student-data endpoint
  checks the owner and has a guardian decision, `EndpointRolesTest` complete, no personal data in
  logs, the backup key never logged or shown — *complex*
- [x] 481.2 **D** The sign-in rate limit trusts only our own proxies: nginx takes the client
  address from Caddy alone (Caddy goes to an unpublished port 8081, the published 8080 uses the
  connection's address) and sends a single `X-Forwarded-For` instead of appending; with and without
  Caddy a forged `X-Forwarded-For` no longer resets `AuthRateLimitFilter`; checked on a
  Docker-in-Docker «server» both ways; test — *complex*

### 482. Release 1.0.0

- [x] 482.1 ADR of 1.x stability (above) — *simple*
- [ ] 482.2 README up to date: every feature claim checked against the code, wiki and site of
  1.0.0; an English `README.en.md` written for an English-speaking teacher from scratch, not a
  translation; a language switch at the top of both — *complex*
- [ ] 482.3 Release by skill `release`: help, E2E, CHANGELOG summary of 1.0.0, version — *simple*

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
