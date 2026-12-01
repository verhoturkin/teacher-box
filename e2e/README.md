# Browser regression suites

Tests are organized by functionality, not by release. Outline: **Rules**, **Running**, **Shards and
instances**, **Boundaries and setup**.

## Rules

- A regression goes into the functional suite under `tests/`, never a `version-X-Y-Z.spec.ts`.
  Cross-module workflows stay whole in `journeys/`; setup comes from `tests/support`. Reset, restore
  and restart scenarios run in the final `operations` project.
- Delete an assertion only after finding the retained test that protects the same behaviour —
  similar names are not enough (board polling and WebSocket delivery are different paths). API-only
  checks verify the packaged application and stay even when backend tests cover the rule.

## Running

From the repository root (Git Bash on Windows):

```bash
./scripts/verify.sh e2e                      # TypeScript and Prettier only
./scripts/e2e.sh                            # all scenarios on a disposable instance
./scripts/e2e.sh tests/materials             # one functional area
./scripts/e2e.sh --project=operations --no-deps # only reset/restore/restart
./scripts/e2e.sh --project=chromium --shard=2/4 # one slice of the suites (what a CI job runs)
E2E_SHARDS=3 ./scripts/e2e.sh               # 3 slices + operations, 4 instances in parallel
```

`E2E_BROWSER_CHANNEL=chrome` uses installed Chrome; CI does too (the Chrome of `ubuntu-latest`), so
it downloads no browser. CI runs the full browser suite; `verify.sh e2e` only checks types and
formatting.

## Shards and instances

The tests share one instance's data and global settings and keep serial chains, so each run keeps
`workers: 1`; speed comes from several instances, never more workers. Each instance is its own
compose project with its own database; project and ports are variables (`E2E_PROJECT`, `E2E_PORT`,
`E2E_TELEGRAM_PORT`, `E2E_LIVEKIT_TCP_PORT`, `E2E_LIVEKIT_UDP_PORT`). `E2E_SHARDS=N` builds the
images once, shifts the ports per instance and writes logs and artifacts to `e2e/test-results/`;
`E2E_NO_BUILD=1` starts images already built.

- `--shard` splits files (serial chains stay whole) and must go with `--project=chromium`:
  Playwright runs a dependency project in full in every shard.
- `operations` runs on an instance of its own (`--project=operations --no-deps`), so its reset
  touches nothing else. CI's `e2e` job is a matrix of four chromium shards plus operations; each
  uploads a blob report and `e2e-report` merges them (artifact `playwright-report`). The jobs only
  read the image layer cache: its one writer is `images`, so no job pays for the cache export.
- Do not rely on the order of files between shards.

## Boundaries and setup

- `identity/`, `schedule/`, `homework/`, `billing/`, `materials/`, `meetings/`, `notifications/`,
  `ai/`, `settings/` and `admin/` own their functional regressions; `family/` — the parent's
  cabinet.
- `setup/` resets the instance and walks the first-run wizard, so it runs in `operations`.
- `layout/` and `accessibility/` cover rendering, geometry, keyboard and contrast — they need a real
  browser even with stubbed API data.
- `journeys/` — cross-module teacher / student workflows with their shared preparation.
- `support/session.ts` creates a fresh API session in the browser's cookie jar; the app restores its
  in-memory access token through the refresh cookie. Never reuse rotated cookies across tests.
  Authentication and language journeys enter credentials through the UI.
  `support/create.ts` and `support/this-week.ts` hold common preparation.
- Bot setup clears its own prior configuration first. The off-time scenario picks a free day through
  the student's busy-time API, so it collides with no other suite's lessons.
- `operations/` resets, restores or restarts; its project depends on `chromium` and uses the same
  disposable instance. Keep one worker until global setting changes and serial journeys are
  isolated. Restore selects the backup named by the creation response, never the first row of the
  list.
