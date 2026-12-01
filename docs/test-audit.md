# Test suite and CI speed audit (480.1)

Temporary note for stage 480 of `docs/PLAN.md`: 480.2 applies the changes ranked here, adds the
after times, and deletes this file once its findings are in the code.

Rule for every change: the coverage gates (JaCoCo lines 90 %, branches 80 %; Vitest 90/80), the lint
rules and the kinds of tests stay as they are. Changes worth under a minute of wall time are dropped
(DRY, YAGNI).

## 1. Measured numbers

### 1.1 CI wall time (GitHub Actions, `ci.yml`)

| Run | Kind | Checks done | Total |
|---|---|---|---|
| 46293415833 | pull request, code change | 7:17 | 7:17 |
| 45465791412 | pull request, code change | 8:09 | 8:09 |
| 46274444813 | push to `main`, docs only (images cached) | 5:40 | 5:40 |
| 46294159346 | push to `main`, release 0.62.4 | 8:00 | 10:52 |

Mix of the last 100 runs: 59 pull requests, 41 pushes to `main`. Of the last 60 merged pull
requests, 7 (12 %) changed only `docs/`, `README*`, `CHANGELOG*` or other `*.md` files and still ran
every job.

### 1.2 Jobs and steps (runs on a code change; range over 46293415833, 46294159346, 45465791412)

| Job | Time | Steps that matter |
|---|---|---|
| Release version | 0:05 | — |
| Docs (wiki links) | 0:06–0:11 | — |
| Backend (verify) | 2:10–2:20 | `mvnw clean verify` 121–151 s |
| Frontend (lint, test, build) | 4:50–6:15 | `npm ci` 21–69 s, lint 48–63 s (`ng lint` 40 s), `npm test` 148–193 s, build 32–41 s |
| Docker images (after backend + frontend) | 0:45–0:55 | image build 11–17 s (cache from E2E), AOT check 17–20 s |
| E2E chromium 1/3, 2/3, 3/3 | 5:35–7:55 | image build 97–165 s, scenarios 216–279 s |
| E2E operations | 3:30–4:35 | image build 104–153 s, scenarios 84–98 s |
| E2E report | 0:12 | — |
| Release only: 4 image builds, 2 publishes, tag, wiki | 2:50 | build-push 81–114 s per platform |

Inside the image build of every E2E job (BuildKit, run 46294159346, shard 1/3):

| Stage | Time |
|---|---|
| frontend `npm ci` → `npm run build` | 20 s → 72 s |
| backend `dependency:go-offline` → `package` → AOT training run | 26 s → 36 s → 31 s |
| export of the layer cache to GitHub Actions (`cache-to`, mode=max) | frontend 47–53 s, backend 32–36 s |

The frontend chain (20 + 72 + 53 s) is the longest path of the build. The same export runs in all
four E2E jobs and in `images`, each writing the same scopes.

**Critical path.** The chromium shards end last (7:00–7:55), then the report. Frontend + `images`
(`needs: [backend, frontend]`) ends 30–60 s earlier, so shortening the shards alone makes it the
critical path.

### 1.3 E2E scenarios (list reporter of run 46294159346)

280 tests, 717 s of test time: chromium shards 220, 213 and 225 s, operations 59 s. A shard step
takes about 50 s more than its tests (instance start, `compose up --wait`, global setup); the shards
are balanced within 12 s. Slowest spec files: `accessibility/forms-focus-and-contrast` 39 s,
`layout/fields-and-lesson-actions` 37 s, `journeys/teacher-and-student` 34 s,
`operations/settings-and-restart` 32 s, `operations/reset-and-restore` 24 s,
`layout/page-actions-and-overflow` 21 s, `materials/board-lifecycle` 20 s; no file takes over 6 % of
the suite.

### 1.4 Backend tests

1404 tests in 251 classes; class times add up to 92 s locally, the slowest class takes 10.9 s (the
first context of the JVM), the next ones under 4 s (`ArchitectureTests`, `ModularityTests`).

**Spring contexts: 27** (27 Spring Boot banners in `target/surefire-reports/*-output.txt`):

- 15 module slices (`@ApplicationModuleTest` through the per-module `@XxxIntegrationTest`
  annotations): one per module plus variants with an extra `@MockitoBean` (meetings `CallServer`,
  notifications `WebPushSender`, schedule `GoogleApi`), extra properties (identity admin login,
  notifications MAX bot `@DynamicPropertySource`, AI fakes) and `RANDOM_PORT` (boards live);
- 12 `@SpringBootTest` contexts, mostly one class each, made unique by one property
  (`teacherbox.backup.keep-days`, `teacherbox.ai.api-key`, `teacherbox.backup.key`, teacher
  password, `teacherbox.scheduling.enabled`) or one mock (`PasswordConfirmation`, `Restarter`,
  `DriveApi`);
- no `@DirtiesContext`; one surefire JVM, no parallel forks; context cache size default 32, so
  nothing is evicted.

The 27 classes that start a context take 52 s together, tests included: about 1–1.5 s per context
after the first. Merging the singletons into shared bases would remove 10–12 contexts, about 15 s.

### 1.5 Local `./scripts/verify.sh` (Windows 11, one part at a time)

| Part | Time | Note |
|---|---|---|
| backend | 115 s | stamp written |
| frontend | lint 64 s, test 109 s (Vitest 77 s), build 30 s | lint and one spec failed, see §4 |
| e2e (compile only) | 3 s | stamp written |
| docker (+ installer) | 12 s | stamp written |
| docs | 11 s | `docs-stamp-selftest` 9 s |

The pre-commit hook skips a part whose stamp matches the commit's tree, so these are the worst case
of one commit.

### 1.6 Duplicated cases

- E2E vs lower layers: 4–6 candidate cases (live settings, reset and restore redirects, contrast
  of portal colours, «Повторить» on a failed load). Each also checks the wiring through a real
  browser; together about 30–90 s spread over the shards, 10–30 s per shard.
- Backend: 10–15 role checks (401/403) repeat what `EndpointRolesTest` scans for every endpoint;
  each is a MockMvc call of milliseconds.
- Frontend: no component tested twice; 17 small `texts.spec.ts` files.

## 2. Ranked changes

Savings are wall time of a pull request run that changes code, unless said otherwise. 1–3 work
together: 1 alone moves the critical path to frontend + `images`, 3 then takes that off.

| # | Change | Saving | Risk to quality | Files |
|---|---|---|---|---|
| 1 | E2E jobs only read the layer cache (`cache-from`, no `cache-to`); `images` is the one writer and drops `needs: [backend, frontend]` so it starts at once | 35–55 s on every shard; `images` leaves the critical path | none: the cache holds layers, not results; the release `image` job keeps its own scopes | `.github/workflows/ci.yml` |
| 2 | Four chromium shards instead of three | 55–70 s (tests 220 → about 165 s per shard), one more runner | none: the same specs on fresh instances; serial chains stay whole (`--shard` splits files) | `ci.yml`, `e2e/README.md`, `scripts/e2e.sh` comment |
| 3 | Split the frontend job: `Frontend (test)` = install + `npm test`; `Frontend (lint, build)` = install + lint + build in parallel | 1:10–1:45 on the frontend path (4:50–6:15 → 3:30–4:40) | none: the same commands; `images` and the release jobs need both | `ci.yml` |
| 4 | Docs-only path filter: a `changes` job; backend, frontend, `images`, E2E skip when only `docs/**` (wiki links still checked), `README*`, `CHANGELOG*` or `*.md` changed | 5:30 → about 0:15 on 12 % of pull requests | low: `docs` and `version` always run; a release changes `pom.xml` and `package.json`, so it never skips; `main` has no branch protection, so skipped jobs block nothing | `ci.yml` |
| 5 | Vitest environment: 286 s of 338 s test time is jsdom set-up per file (390 files). Try `isolate: false` or a lighter DOM, keep it only if green three times in a row with the same coverage | 40–90 s of the 148–193 s test step, after 3 off the critical path; also local | medium: shared module state between files may hide or cause order bugs; measure first, drop if any spec changes behaviour | `frontend/vitest.config.ts` (or `angular.json` test options) |

Expected after 1–4: the shards become about 5:55 instead of 7:00–7:55 (build 112 s, scenarios
about 215 s), frontend about 4:40, `images` about 4:00 in parallel: a code pull request about
6:10 instead of 7:15–8:10 (−20–25 %); a docs-only one about 0:15.

### Dropped (under a minute or not on the critical path)

- Merge Spring test contexts (27 → 15–17): about 15 s, backend is not on the critical path.
- Drop duplicated E2E or backend role cases: 10–30 s per shard and seconds in the backend, against
  the loss of a real-browser or per-controller check.
- Skip the AOT training run in E2E images: 31 s on the backend chain, which is shorter than the
  frontend chain, so about 0 s of wall time.
- Share one image build between the E2E jobs (build job + artifact): moves the same 2–2.5 min in
  front of the shards and adds upload and load; saves runner minutes, not wall time.
- Skip the push-to-`main` run after a merge: saves runner minutes only, and the run is the release
  path (ADR-0063).
- Cache `node_modules`: `npm ci` is 21–69 s; after 3 it is off the critical path.

## 3. What was not measured

- Local E2E (`./scripts/e2e.sh`, Docker builds of four instances): taken from CI only.
- Variance: three code runs and one docs run; the shard times move by ±40 s between runs.
- The effect of change 5 can only be measured by trying it (480.2).

## 4. Found on the way (not speed)

- `e2e/telegram-mock/server.mjs` line 182 (commit 12c2c9d9, 479.2) is not Prettier-formatted, so
  `./scripts/verify.sh frontend` (lint, `format:check`) fails on `release/1.0.0`; the pre-commit
  hook did not catch it because a change under `e2e/` runs only the `e2e` part, while the Prettier
  check of `e2e/` lives in the frontend lint.
- `features/schedule/teacher/schedule-page.spec.ts` › "filters the calendar by a student or a group
  and goes to a day of the mini-month" fails locally on 2026-12-01, also when run alone (expected
  `2026-12-14`, got `null`): it looks tied to the current date, so CI will fail on it too.
- Locally Vitest spends 1609 s of jsdom environment set-up against 482 s of tests (more workers):
  the same pattern as in CI, which backs change 5.
