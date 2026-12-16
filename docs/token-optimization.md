# Token optimization backlog (Gemini in Antigravity)

Follow-up items deferred after applying the quick wins (`--reporters=dot` in
`frontend/package.json`, `.claude/worktrees/` cleanup, stricter `.agents/hooks/big-read.mjs` 25 KB
limit and deny list, and compact `GEMINI.md` with strict `flash` routing).

## Deferred items

1. **Thin orchestrator + `/compact` discipline:**
   - Keep the planning/orchestrator session minimal: hold only the plan, commit hashes, and 2–3 line
     subagent reports; never read implementation diffs or large source files in the orchestrator.
   - Use `/compact` in long implementation sessions after finishing a logical phase (e.g. after
     investigation before editing).
2. **Protect Gemini prefix cache:**
   - Avoid editing `AGENTS.md`, `GEMINI.md`, or `.agents/hooks.json` mid-session (invalidates cached
     system prefix).
   - Avoid re-reading the same files in one session; cap search output (`Select-Object -First 30` /
     `head -n 30`) before calling `read_file` with `StartLine`/`EndLine`.
3. **Tighter verification output (`scripts/verify.sh`):**
   - Lower default `VERIFY_TAIL` in `scripts/verify.sh` from 80 to 40–50 lines (full logs remain in
     `.verify-logs/<step>.log` for targeted grep).
   - Prefer `./scripts/verify.sh <part>` over raw `npm test` / `npm run lint` / `npm run build` /
     `./mvnw clean verify` to keep stdout minimal.
4. **Slim down always-on `AGENTS.md` (~6–6.4k tokens/turn):**
   - Extract static reference tables (module dependency matrix in `AGENTS.md` §4.2, SPI reference in
     `backend/AGENTS.md`) into `docs/architecture.md` via progressive disclosure, keeping only short
     invariants and links in `AGENTS.md` (saves ~1.5–2k tokens per turn across every agent).
5. **Global skills audit (machine-local):**
   - Review global plugins such as `ponytail` (currently injects 6 skill descriptors, ~400
     tokens/turn) in Plugins Manager and disable unused skills if not needed.
