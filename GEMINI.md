# GEMINI.md

Project rules — in `AGENTS.md` (auto-loaded by Antigravity, single source for all agents,
including workflow §10, context economy §11, environment §12, replies §14); `backend/AGENTS.md`
and `frontend/AGENTS.md` load when you work there. Add new shared rules to `AGENTS.md`, not here.

## Antigravity specifics

- Broad searches across many files — delegate to the `research` subagent.
- Multi-doc sync (3 or more docs, or syncing docs before a release) — delegate to a subagent on a
  lighter model (`Model: "flash"`) following `.claude/agents/docs-sync.md`; a single doc edit or
  ticking a checkbox in `docs/PLAN.md` is done inline.
- Don't run `npm run format` for files you edited: the `PostToolUse` hook in `.agents/hooks.json`
  (`.agents/hooks/format.mjs`) formats `frontend/src` and `e2e` files automatically.
- Browser checks: delegate to the `browser` subagent (`Model: "flash"`); inspect text/DOM first,
  take one final screenshot.
- `package-lock.json`, `node_modules/`, build output (`frontend/dist/`, `frontend/.angular/`,
  `backend/target/`), `backend/data/`, `e2e/test-results/`, `docs/assets/` and
  `frontend/src/testing/help-articles.fixture.json` are blocked from `read_file` by the
  `PreToolUse` hook `.agents/hooks/big-read.mjs`.
- A whole-file `read_file` of a text file over 40 KB is refused by `.agents/hooks/big-read.mjs`:
  grep the outline first (`^##` for Markdown, symbols for code), then call `read_file` with
  `StartLine`/`EndLine`.
- Simple mechanical subtasks (search, doc sync) — delegate to a subagent on a lighter model
  (`flash`); keep complex ones for the main model (`inherit`).
- Session chain (`AGENTS.md` §10.5): the planning session orchestrates. It launches only the
  current substep's subagent (`invoke_subagent` with `TypeName: "self"`, shared workspace
  `inherit`, no push; pick `Model` by the complexity mark — *simple* `flash` or `inherit`,
  *complex* `inherit`), verifies the reported commit and its `[x]` in `docs/PLAN.md`, starts the
  next one and tells the user in 2–3 lines what the step did and which step started. Never launch
  substeps ahead of time. Before the release step of a release that changes UI — run a browser
  check via the `browser` subagent. Push, PR and tags only after the user says so; CI tags the
  merge commit (ADR-0063).
- Library docs — context7 MCP.
