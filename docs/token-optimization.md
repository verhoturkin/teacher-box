# Token optimization backlog (Gemini in Antigravity)

Implemented quick wins (`--reporters=dot` in `frontend/package.json`, `.claude/worktrees/` cleanup,
stricter `.agents/hooks/big-read.mjs` 25 KB limit and deny list, compact `GEMINI.md` with strict
`flash` routing) and repo-level follow-ups:

- [x] **Thin orchestrator + `/compact` discipline:** added to `AGENTS.md` (§10.5, §11) and
  `GEMINI.md`.
- [x] **Protect Gemini prefix cache:** added mid-session config edit warning, no-reread rule, and
  capped search output guidance to `GEMINI.md` and `AGENTS.md` §11.
- [x] **Tighter verification output (`scripts/verify.sh`):** lowered default `VERIFY_TAIL` from 80
  to 40 lines; documented preferring `./scripts/verify.sh <part>` over raw build/lint/test commands
  in `AGENTS.md`, `backend/AGENTS.md`, `frontend/AGENTS.md`, and `docs/agent-environment.md`.
- [x] **Slim down always-on `AGENTS.md`:** extracted the module dependency matrix (`AGENTS.md` §4.2)
  and shared kernel SPI table (`backend/AGENTS.md`) into [`docs/architecture.md`](architecture.md),
  keeping short invariants and links in the always-loaded files.

## Remaining machine-local item

- [ ] **Global skills audit (machine-local):** review global plugins such as `ponytail` (currently
  injects 6 skill descriptors, ~400 tokens/turn) in Antigravity Plugins Manager and disable unused
  skills if not needed.
