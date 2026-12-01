# Load tests

Plan of stage 479 (`docs/PLAN.md`): what a large instance looks like, which scenarios load it, how
each one is measured and what the report holds. Substeps 479.2–479.4 follow this file. Load tests
are run by hand before a release; `./scripts/verify.sh` does not run them.

## 1. Tooling

- **k6 in a container** (`grafana/k6:1.8.0`), no npm dependency. Scripts are plain k6 JavaScript
  in this folder; the WebSocket scenario uses k6's `k6/websockets` module. `homework.js`,
  `reminders.js` and `backup.js` import the peak's VU functions from `peak.js` to run S1 alongside.
- **`load/compose.load.yaml`** — an overlay on the production `compose.yaml` (images built from
  the commit under test with `compose.build.yaml`, profile `calls` on). Its own project
  `teacher-box-load` (own data volume, frontend on `127.0.0.1:LOAD_PORT`, 8092), so a developer's
  portal is never touched. It:
  - turns the auth rate limit off: `TEACHERBOX_SECURITY_AUTH_RATE_LIMIT_REQUESTS=0` (k6 logs in 200
    students from one IP; the default 30/min per IP would block the seed and the token refreshes);
  - points `TEACHERBOX_NOTIFICATIONS_TELEGRAM_API_URL` at the Telegram mock from
    `e2e/telegram-mock` (service `telegram`);
  - turns the scheduled backup off (`TEACHERBOX_BACKUP_CRON=-`), backups are started by the scripts;
  - serves the mock's web push endpoints on https 8443 (push endpoints must be https): a one-shot
    `tls` service makes a self-signed certificate with the backend image's `keytool` into the
    `load-tls` volume, and the backend's `JAVA_TOOL_OPTIONS` trust only it;
  - fixes the LiveKit key and secret (`load`) for the backend, LiveKit and the `lk` service;
  - adds a `k6` service (profile `load`) on the compose network that mounts `load/` and writes to
    `load/results/` (git-ignored). Base URL `http://frontend:8080`, so nginx is in the path as in
    production.
- **`load/stats.sh`** — samples `docker stats --no-stream` of `backend`, `frontend` and `livekit`
  every 15 s into `load/results/<run>-stats.csv` (time, CPU %, memory, restart count) while a
  scenario runs (`INTERVAL` to change).
- **`load/lib/api.js`** — login (`POST /api/auth/login`, Bearer token), re-login before the
  15-minute access-token expiry, request tags (`kind: read|write`, `name: <endpoint group>`), a
  `server_errors` counter of 5xx responses (and of failed connections), the thresholds of §4 per
  scenario and `handleSummary`. Two sign-ins of one user at the same moment conflict (409
  `concurrent.modification`: the login updates the user row's version), so `login` tries again —
  a finding for 479.3.

Every scenario script has thresholds that encode the targets (§4), so k6 exits non-zero when one is
missed, and a `handleSummary` writing `load/results/<scenario>.json`. Write groups get an
always-true threshold only so that their p50/p95/p99 reach the summary (k6 keeps per-tag numbers
only for thresholds).

## 2. Target server

The production compose limits are the target: they are what an installation gets by default.

| Service | `mem_limit` | `cpus` | Notes |
|---|---|---|---|
| `backend` | `TEACHERBOX_MEMORY_LIMIT` 1g | `TEACHERBOX_CPU_LIMIT` 2 | heap = 50 % of the limit (75 % before 479.3); H2 file DB; Hikari 10; virtual threads |
| `frontend` (nginx) | 128m | 1 (0.5 before 479.4) | |
| `livekit` (profile `calls`) | `TEACHERBOX_LIVEKIT_MEMORY_LIMIT` 512m | `TEACHERBOX_LIVEKIT_CPU_LIMIT` 2 | |

- **Recommended** candidate: these defaults on a 2 vCPU / 2 GB server (the limits sum to ≈1.7 GB;
  `cpus` are caps, not reservations).
- **Minimum** candidate: S1 and S5 rerun with `TEACHERBOX_MEMORY_LIMIT=768m`,
  `TEACHERBOX_CPU_LIMIT=1`, `TEACHERBOX_LIVEKIT_CPU_LIMIT=1` (a 1 vCPU / 1.5 GB server). It becomes
  the minimum only if the targets hold.
- The host runs k6 outside the caps and has at least 4 spare cores, so k6 does not steal CPU from
  the portal; the report states the host.

## 3. Profile of a large instance (seed)

One teacher, two years of history, ~200 students:

| Data | Volume | How the seed makes it |
|---|---|---|
| Students | 200: 170 individual, 30 in 5 groups of 6 | `POST /api/teacher/students`, then `POST /api/auth/invites/{token}/accept`; logins `s001`…`s200`, password `LOAD_PASSWORD` |
| Groups | 5 | `POST /api/teacher/groups` |
| Lessons | ≈20 000 past (one a week per student or group, 104 weeks) + 4 weeks ahead | `POST /api/teacher/schedule/lessons` with a past `startsAt`, `allowOverlap: true` |
| Charges | one per past lesson | `PUT /api/teacher/schedule/lessons/{id}/outcome`, a group's `…/attendance` with every member `ATTENDED` (the billing listener charges) |
| Payments | ≈4 800 (monthly per student) | `POST /api/teacher/billing/payments` with a past `paidOn` |
| Homework | ≈20 000 assignments (weekly per student), 70 % submitted, all submitted reviewed | `POST /api/teacher/homework/assignments`; as the student `POST /api/me/homework/tasks/{id}/submissions` with one 1 MB file of random bytes (unique, since files are stored once by SHA-256); `POST /api/teacher/homework/tasks/{id}/review` |
| Boards | 200 personal + 5 group boards, scene ≈300 elements, 2 images of 500 KB each | `BoardsController` create, `PUT /api/boards/{id}/scene`, `PUT /api/boards/{id}/files/{fileId}` |
| Messengers | every student linked to Telegram (mock chat id = student number) | `POST /api/me/channels/TELEGRAM/link-code`, then the code into the mock's `/inject` (as `e2e/tests/journeys/groups-and-messengers.spec.ts`) — after the history, so the past does not flood the mock |
| Web push | one subscription per student, endpoint = the mock's `https://telegram:8443/push/<n>` | `POST /api/me/push/subscriptions` with the P-256 generator point as `p256dh` (a valid key; the mock decrypts nothing) and a random `auth`; the mock's `/push/:id` route answers 201 and counts, `GET /push` gives the counts |
| Inbox | whatever the events above produce | — |

- **`load/seed.js`** — one k6 run against the API: `setup` makes the students (accepting their
  invites) and groups, then one iteration per student or group (20 VUs, `CONCURRENCY`); no
  production code path changes, no dev profile. It refuses to run when students already exist.
  `STUDENTS`, `WEEKS`, `FILE_KB` and `IMAGE_KB` shrink it for a smoke run.
- After seeding, the `teacherbox-data` volume is saved to `load/results/seed.tar.gz`; each scenario
  starts from that copy, so runs are comparable. The report gives the seed's counts, the size of
  `db/`, of the files and of the whole data dir.

## 4. Targets

- Reads (`GET`): p95 < 500 ms per endpoint group, at the given load.
- No 5xx (`server_errors` count = 0) outside the restart window of S5b.
- Memory flat over an hour (S1-soak): backend memory at minute 60 within 10 % of minute 10, no
  restart (restart count unchanged, `ExitOnOutOfMemoryError` would show as one).
- Writes have no hard target; their p50/p95 are reported, and a p95 over 2 s is a bottleneck to
  look at in 479.3.

## 5. Scenarios

| # | Scenario | Script | What a teacher feels |
|---|---|---|---|
| S1 | Evening peak of cabinets and the schedule | `peak.js` | pages open slowly |
| S2 | Homework submissions with files | `homework.js` | students' uploads hang or fail |
| S3 | A group board live | `boards.js` | strokes appear late on others' screens |
| S4 | Reminder burst | `reminders.js` | reminders come late |
| S5 | Backup with its trial restore; restore | `backup.js` | the portal slows during a backup; how long a restore takes it down |
| S6 | A LiveKit call | `lk load-test` (no k6) | a group call stutters |

### S1 — evening peak (`peak.js`)

- 50 student VUs (a quarter of the students online at once) + 1 teacher VU, ramp 2 min, hold 10
  min. Then a stress step to 200 student VUs for 5 min to find the knee (reported, not a target).
- A student session, think time 5–15 s between pages, as the frontend calls them:
  - every page: `GET /api/public/portal`, `/api/me/billing/visible`, `/api/me/homework/summary`;
  - home: `/api/me/schedule/summary`, `/api/me/billing/summary`;
  - schedule: `/api/me/schedule/lessons?from&to` (this week and the next);
  - payments: `/api/me/billing`; homework: `/api/me/homework`, one `/tasks/{id}`;
  - inbox: `/api/me/notifications?page=0&size=20`;
  - background polls: `/api/me/notifications/unread-count` every 60 s, `/api/me/meetings/calls`
    every 10 s while on home (it calls LiveKit `ListRooms`/`ListParticipants` with no cache — a
    likely bottleneck, so it has its own `name` tag).
- The teacher: home (`/api/teacher/{schedule,billing,homework,notifications}/summary`,
  `schedule/unmarked`, `schedule/requests`, `homework/review-queue`), the week
  (`/api/teacher/schedule/lessons?from&to`), `/api/teacher/students`,
  `/api/teacher/billing/overview`, `/operations?month`, `/api/teacher/homework/journal`;
  `/api/teacher/meetings/calls` every 10 s.
- **Measured:** p50/p95/p99 per `name`, 5xx, backend and nginx CPU/memory from `stats.sh`.
- **S1-soak:** the same at 50 VUs for 60 min (`DURATION=60m`) — the memory target.

### S2 — homework submissions (`homework.js`)

- With S1 at 50 VUs in the background: 30 student VUs each submit to an open task 1–3 files of
  2–5 MB (multipart `files`, optional `text`) over 10 min; the teacher VU opens the review queue
  and reviews.
- **Measured:** submit p50/p95 and MB/s, S1 read p95 during the uploads (separate tag), 4xx/5xx,
  backend memory peak, data dir growth.

### S3 — group board (`boards.js`)

- 1 room × 15 participants (a tutor teaches one group at a time), then 3 rooms × 15 as headroom.
  Each participant gets a ticket (`POST /api/boards/{id}/live`), opens
  `/api/public/boards/live?ticket=…` and pings every 30 s. In each room 3 drawers send `elements`
  every 100 ms and save the scene with `PUT /api/boards/{id}/scene` every 2 s (the client's
  debounce); all 15 send `pointer` at the client's rate (read from
  `frontend/src/app/features/boards/editor/board-live.ts`: every 50 ms while moving); everyone
  polls `GET …/scene` every 30 s.
- A group has 6 students, so a room of 15 is the teacher and the group's members, each in several
  tabs: the server keeps a peer per channel, not per user. `ROOMS`, `PER_ROOM`, `DRAWERS` and
  `DURATION_S` (300) set the run.
- A drawer puts `Date.now()` in an element's `customData.sentAt`; receivers in the same k6
  process take the difference (one clock). The server passes `customData` through.
- **Measured:** fan-out latency p95 (target < 200 ms), scene save p95 and conflicts, WebSocket
  errors and closes, backend CPU.

### S4 — reminder burst (`reminders.js`)

- The script creates one lesson per student, all starting at the same minute just after the
  reminder lead time, so one run of `LessonReminders` (every 5 min) sends 200 reminders to
  Telegram and web push at once; S1 at 50 VUs runs alongside.
- The baseline of the mock's counts is taken 30 s after the lessons are made (their "new lesson"
  notices go first); a watcher VU then polls `GET /sent` and `GET /push` every 2 s for `WAIT_S`
  (900).
- **Measured:** `reminder_burst` — from the first reminder the mock got to the last one (the job's
  start is not visible from outside; it is at most 2 s before the first), `reminders_missing`
  (target: all 400 delivered within 2 min), S1 read p95 during the burst.

### S5 — backup and restore (`backup.js`)

- **S5a:** with S1 at 50 VUs, `POST /api/teacher/backups`. Measured: time to finish, archive size,
  no `.broken` marker (the trial restore passed), S1 read p95 and backend memory peak during it.
  Then 14 more backups (`COPIES`), each after a write, and the sum of the sizes
  `GET /api/teacher/backups` lists — the size of the 15 kept copies (`keep-days` 14).
- **S5b** (`-e MODE=restore`, after S5a): with S1 running, `POST
  /api/teacher/backups/{name}/restore` (password) of the newest copy; the backend restarts itself
  (`TEACHERBOX_BACKUP_RESTART` is on in the image). Measured: downtime (first failed to first good
  `GET /api/public/portal`, polled every second), the 5xx count (no threshold: S1 gets them while
  the backend is down; their times are in the JSON output if needed), counts of students and
  lessons equal before and after, S1 read p95 back on target within 1 min.

### S6 — LiveKit call

- `livekit/livekit-cli:v2.16.0` container (service `lk`) on the compose network, with the key and
  secret of the overlay; one room, 2 min per step at 2, 5, 10 and 15 participants. An `lk` tester
  either publishes or subscribes, so N participants are `min(N, 5)` video publishers (the teacher
  and up to 4 students), `N - min(N, 5)` audio publishers and N subscribers (§6).
- **Measured:** LiveKit CPU and memory per step from `stats.sh` → CPU per participant, packet loss
  and bitrate from `lk`'s summary. Target: 15 participants within `TEACHERBOX_LIVEKIT_CPU_LIMIT`
  and memory limit with no loss reported.

### Dropped

- **Nightly retention jobs** — they run at 03:00–04:40 when nobody is on the portal, and an API seed
  cannot age rows past their 90/365-day cut-offs, so they would delete nothing; tests cover them.
- **Google Drive upload** — runs on its own thread after the backup and measures Google, not us.

## 6. Running

Git Bash on Windows needs `export MSYS_NO_PATHCONV=1` first, or `/load/…` paths are rewritten.

```bash
L="docker compose -f compose.yaml -f compose.build.yaml -f load/compose.load.yaml --profile calls"
$L up -d --build --wait
$L run --rm k6 run /load/seed.js                     # the seed: hours for the full profile
```

Save the seeded volume once, and put it back before every scenario (S5b follows S5a without it):

```bash
V="-v teacher-box-load_teacherbox-data:/data -v $PWD/load/results:/out"
$L stop backend && docker run --rm $V alpine tar czf /out/seed.tar.gz -C /data . && $L up -d --wait
$L stop backend && docker run --rm $V alpine sh -c 'rm -rf /data/* && tar xzf /out/seed.tar.gz -C /data'   && $L up -d --wait
```

The scenarios, each with `stats.sh` alongside (`kill %1` after it):

```bash
./load/stats.sh s1 & $L run --rm k6 run /load/peak.js
./load/stats.sh s1-soak & $L run --rm k6 run -e DURATION=60m -e STRESS_VUS=0 /load/peak.js
./load/stats.sh s2 & $L run --rm k6 run /load/homework.js
./load/stats.sh s3 & $L run --rm k6 run /load/boards.js            # -e ROOMS=3 for the headroom
./load/stats.sh s4 & $L run --rm k6 run /load/reminders.js
./load/stats.sh s5a & $L run --rm k6 run /load/backup.js
./load/stats.sh s5b & $L run --rm k6 run -e MODE=restore /load/backup.js
# S6, one step per N in 2 5 10 15 (V = min(N, 5)):
./load/stats.sh s6-$N & $L run --rm lk load-test --room load --duration 2m --video-resolution medium   --video-publishers $V --audio-publishers $((N - V)) --subscribers $N
```

The minimum candidate: `TEACHERBOX_MEMORY_LIMIT=768m TEACHERBOX_CPU_LIMIT=1
TEACHERBOX_LIVEKIT_CPU_LIMIT=1` in the environment of `$L up -d --wait`.

**Smoke run** (479.2; 14 students: 2 alone, 2 groups of 6), a minute or two each:

```bash
S="-e STUDENTS=14 -e VUS=1 -e RAMP_S=5"
$L run --rm k6 run -e STUDENTS=14 -e WEEKS=10 -e FILE_KB=10 -e IMAGE_KB=10 -e CONCURRENCY=4 /load/seed.js
$L run --rm k6 run $S -e DURATION=40s -e STRESS_VUS=0 /load/peak.js
$L run --rm k6 run $S -e DURATION=40s -e UPLOADERS=2 -e MIN_MB=0.1 -e MAX_MB=0.5 /load/homework.js
$L run --rm k6 run -e STUDENTS=14 -e PER_ROOM=2 -e DRAWERS=1 -e DURATION_S=20 /load/boards.js
$L run --rm k6 run $S -e DURATION=60s -e COPIES=2 /load/backup.js
$L run --rm k6 run $S -e DURATION=60s -e MODE=restore /load/backup.js
$L run --rm k6 run $S -e WAIT_S=720 /load/reminders.js
$L run --rm lk load-test --room load --duration 20s --video-publishers 1 --audio-publishers 1 --subscribers 2
```

## 7. Report (479.3)

`load/report.md` (committed, linked from the PR), English, with:

1. Environment: host CPU/RAM/OS, Docker version, commit, limits of each run.
2. Seed: counts per row of §3, sizes of `db/`, files and the data dir.
3. Per scenario: load (VUs, duration, requests), p50/p95/p99 per endpoint group, errors by status,
   5xx count, CPU and memory avg/max per container; a pass/fail line per target.
4. S1-soak: backend memory at minutes 10, 30, 60 and the restart count.
5. S5: backup time and size, trial restore result, size of 15 kept copies, restore downtime.
6. S3 fan-out latency; S4 delivery time; S6 CPU/memory per participant.
7. Bottlenecks found and their fixes (commit, before/after numbers).
8. The numbers 479.4 needs: minimum and recommended server and disk (data dir after two years +
   15 backups, with headroom).
