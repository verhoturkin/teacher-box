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
- **Prefix cache:** avoid editing `AGENTS.md`, `GEMINI.md`, or `.agents/hooks.json` mid-session
  (invalidates cached system prefix); avoid re-reading files already in context, and cap search
  output (`Select-Object -First 30` / `head -n 30`) before `read_file` with `StartLine`/`EndLine`.
- **Session chain (`AGENTS.md` §10.5):** keep the orchestrator thin (plan, commit hashes, 2–3 line
  reports only — never read diffs or large source files there). Launch one substep at a time
  (`invoke_subagent`, `TypeName: "self"`, `Workspace: "inherit"`, no push), verify commit + `[x]`
  in `docs/PLAN.md`, report in 2–3 lines, and start the next. Use `/compact` in long sessions after
  a logical phase. UI release → `browser` check before the release substep. Push, PR, tags only on
  user request (CI tags merge commit, ADR-0063).
- **Library docs:** context7 MCP.
