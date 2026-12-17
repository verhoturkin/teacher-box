# Agent environment

Details moved out of `AGENTS.md` (stage 387.1, chain step 353.1) so that every session loads less;
the rules are unchanged. Read the section you need: `grep -n '^##' docs/agent-environment.md`.

## Repository layout

```
docs/          PLAN.md, architecture.md, design-system.md, screens.md, glossary.md, writing.md, operations.md, modules/, adr/, roadmap/, screens/, wiki/
backend/       Spring Boot app — src/main/java/ru/teacherbox/{shared,platform,<modules>}
frontend/      Angular app — src/app/{core,shared,features/<module>}
docker/        Dockerfile (targets backend, frontend), nginx
compose.yaml   ready GHCR images;  compose.build.yaml — override that builds from the source
e2e/           Playwright tests against a running instance
scripts/       verify.sh (all checks = pre-commit = CI), e2e.sh, agent-setup.sh, check-agents.sh, publish-wiki.sh
.env.example   every TEACHERBOX_* variable;  .githooks/pre-commit;  .github/workflows/
```

Deployment: Docker Compose — nginx + backend (ADR-0031), images in GHCR (ADR-0032).

## Rarely needed reading

| Task | Read |
|---|---|
| Running the product | `README.md`, [`operations.md`](operations.md), `docs/wiki/` (the [wiki](https://github.com/verhoturkin/teacher-box/wiki), Russian) |

## Commands

Prefer `./scripts/verify.sh <part>` over raw `npm test` / `npm run lint` / `npm run build` /
`./mvnw clean verify` to keep stdout minimal (full logs go to `.verify-logs/<step>.log`).

```bash
./scripts/verify.sh                    # all checks (= pre-commit = CI); full logs in .verify-logs/
./scripts/verify.sh backend|frontend   # one part
./scripts/verify.sh e2e                # the E2E tests compile and are Prettier-formatted
./scripts/verify.sh docs               # wiki links, agent configs in sync, stamp test
./scripts/verify.sh docker             # compose files, image build, nginx config + installer
./scripts/verify.sh installer          # only shellcheck of scripts/ and the dry run of install.sh
cd backend && ./mvnw clean verify      # tests + JaCoCo gates + Modulith verify
cd backend && ./mvnw spring-boot:run   # API :8080, data in ./backend/data
cd frontend && npx -y npm@11 ci        # npm >= 11 (ADR-0007)
cd frontend && npm run lint && npm test && npm run build
cd frontend && npm start               # :4200, proxy /api -> :8080
./scripts/e2e.sh                       # Playwright, fresh instance (:8091); locally E2E_BROWSER_CHANNEL=chrome
docker compose -f compose.yaml -f compose.build.yaml up -d --build   # build from the source
```

### Verify stamps and the pre-commit hook

A part that passes writes `.verify-logs/<part>.ok` (the tree it checked); a part with a skipped
check leaves no stamp. The pre-commit hook (`verify.sh staged <part>`) checks the content of the
commit: it skips a part stamped for exactly the index tree, runs it in place when the working tree
equals the index, else on a temporary export of the index (slower: `git add -p`, unstaged edits and
untracked files cost a run). So stage everything, then run `verify.sh <part>` after the final edit.

### CI (`.github/workflows/ci.yml`)

The critical path of a code change is the E2E shards (image build + scenarios), then the frontend
tests; a change of only `docs/**` or `*.md` runs just `version` and `docs`. Not worth it (480.1
audit): merging Spring test contexts (about 15 s, off the critical path), one shared E2E image build
(runner minutes, not wall time), Vitest `isolate: false` (no saving, 480.2).

## Local environment

- Windows 11, PowerShell 5.1 (no `&&` — use `;` and `if ($?)`); Git Bash for `*.sh`; `mvnw.cmd`.
- JDK 25, Maven 3.9 (use `mvnw`), Node 22, npm 10 (install with `npx -y npm@11 ci|install` —
  ADR-0007), Docker (daemon may be down — check `docker info`).
- Files: UTF-8 no BOM, LF.

## Cloud environment

Linux container; setup script `scripts/agent-setup.sh` — hooks path, `npm ci` in `frontend/`,
`e2e/`.

- JDK 25 is installed (`java -version`), so `./scripts/verify.sh backend` runs here.
- Docker is installed but its daemon is not started: run `(dockerd > /tmp/dockerd.log 2>&1 &)`
  as root, wait for `docker info`; then try `./scripts/verify.sh docker` and `./scripts/e2e.sh`
  (Chromium for Playwright is preinstalled; image pulls go through the proxy).
- Run every part the change touches; if a step still cannot run, say in the reply and the PR
  what was not run and why; never claim an unrun check green, never weaken a check to get green.
