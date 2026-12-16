# GEMINI.md

Project rules live in `AGENTS.md` (auto-loaded with nested `backend/` and `frontend/` `AGENTS.md`).
Add shared rules to `AGENTS.md`, not here.

## Antigravity specifics

- **Model routing:** always use `Model: "flash"` (or `"flash_lite"` for mechanical edits) for
  `research`, `browser`, `docs-sync`, and `*simple*` plan substeps; reserve `inherit` for
  `*complex*` substeps, architecture, and subtle debugging.
- **Delegation:** broad searches → `research` subagent; multi-doc sync (3+ docs or pre-release) →
  subagent following `.claude/agents/docs-sync.md`; UI checks → `browser` subagent (text/DOM
  first, one final screenshot).
- **Hooks (`.agents/hooks.json`):** `big-read.mjs` blocks noise/generated files and whole-file
  `read_file` over 25 KB (grep outline first, then read with `StartLine`/`EndLine`); `format.mjs`
  auto-formats `frontend/src` and `e2e` on write/edit — do not run `npm run format`.
- **Session chain (`AGENTS.md` §10.5):** orchestrator launches one substep at a time
  (`invoke_subagent`, `TypeName: "self"`, `Workspace: "inherit"`, no push), verifies commit + `[x]`
  in `docs/PLAN.md`, reports in 2–3 lines, and starts the next. UI release → `browser` check before
  the release substep. Push, PR, tags only on user request (CI tags merge commit, ADR-0063).
- **Library docs:** context7 MCP.
