# Docs audit for 1.0.0 (477.1, temporary)

Inventory of every Markdown doc outside `docs/archive/`; 477.2–477.5 act on it, 477.5 deletes this
file. Sizes are bytes in the working tree on 2026-11-30.

## Summary

- **Now:** 147 files, 1.27 MB (`docs/**`, root and nested agent files, `e2e/README.md`,
  `frontend/README.md`, `.claude/agents`, the three own skills). Not counted: the vendored
  `m3-expressive` skill (25 files, 723 KB, kept twice — `.claude/skills` for Claude Code and
  `.agents/skills` for Codex, `scripts/check-agents.sh` keeps them identical; read by reference,
  never whole) and `docs/archive/` (141 files, 1.9 MB).
- **Expected after 477.2–477.5:** 142 files, ≈1.07 MB (−195 KB, −15 %). ADR bodies (521 KB) stay
  as written, so what an agent or a reader actually opens goes from ≈745 KB to ≈550 KB (−26 %).
  Out of the tree besides: `docs/archive/` (1.9 MB), `docs/sketches/` boards (808 KB), the
  loading-indicator preview page.
- **Decisions:**
  - `docs/archive/` — **delete** (477.2). Git keeps it: `git show v0.62.4:docs/archive/<path>`.
    ≈23 links into it become plain text or go: `AGENTS.md` (§2, §11), `CHANGELOG.md`, ADRs 0023,
    0024, 0025, 0048, 0050 and the `adr/README.md` row of 0048, `agent-environment.md`, `PLAN.md`,
    `roadmap/README.md`, the `docs-sync` agent (both copies), the `release` skill (both copies),
    `.ignore`. The release workflow stops archiving: a finished release section is just deleted from
    `PLAN.md` (git and the tag keep it) — `AGENTS.md` §8.4, `PLAN.md` «How to use» and the skill
    say so.
  - `CHANGELOG.md` — **0.x entries go** (477.2): the file keeps its header and one line «Выпуски
    0.x — в [Releases](…/releases) и тегах `v0.*`»; the version-renaming note goes too. The 1.0.0
    summary entry itself is written in 481 by the `release` skill (one entry: what the portal is
    and does, not a diff against 0.62). The skill's «move older entries to the archive» step goes.
  - ADRs — **bodies stay as written**; superseded ones are already marked in the «Status» column of
    `adr/README.md`. 477.4 cuts the «Decision» column to one short line (now up to 5 lines, e.g.
    0040, 0053) and writes the status uniformly (`active` / `superseded by NNNN` / `amended by …`):
    24 KB → ≈12 KB.
  - `docs/sketches/`, `docs/notes/`, the preview page, done roadmap items — **delete** (477.2): the
    redesigns they served shipped (0.57–0.62), the canvases stay the source of the boards, the
    spacing audit became ADR-0068. The loading-indicator geometry is still read by
    `frontend/scripts/loading-geometry.mjs`, so its input files move next to that script.
  - Biggest cuts: `docs/modules/` 169 → ≈118 KB (≈40 provenance tags per big spec),
    `design-system.md` 102 → ≈75 KB (it is normative; the cut is M3 numbers the skill already
    has), `operations.md` 44 → ≈22 KB (topics the wiki already explains to the administrator), `docs/notes/` −21 KB,
    `README.md` 23 → ≈10 KB, `adr/README.md` 24 → ≈12 KB, `CHANGELOG.md` 11 → ≈1 KB,
    `e2e/README.md` 14 → ≈5 KB.
  - `screens/`, the wiki (except Update), the roadmap proposals not built yet and the vendored
    skill stay.
  - Rule for every shortened doc: current rules only — no «раньше / было / с версии», no retelling
    of an ADR (link it), no repeating the code (names of classes and files are enough), one home per
    topic.

## Table

Readers: **A** — agents and developers (`AGENTS.md` §2), **T** — the teacher, **Adm** — the
administrator, **N** — a newcomer installing it. Step: which of 477.2–477.5 does it.

### Root, agent files, tests

| File | Size | Readers | Verdict | Reason | Step |
|---|---:|---|---|---|---|
| `README.md` | 22.8 KB | N, T | shorten → ≈10 KB | 300 of 480 lines are the screenshot gallery (35 shots of 0.62.3); features list repeats wiki «Возможности»; the site (477.6) takes the gallery | 477.5 |
| `CHANGELOG.md` | 11.1 KB | T, Adm | shorten → ≈1 KB | 0.x entries out, see the decisions | 477.2 |
| `AGENTS.md` | 10.8 KB | A | keep, edit | archive lines (§2, §8.4, §11) | 477.2 |
| `CLAUDE.md` | 1.5 KB | A | keep | Claude-only extras, imports `AGENTS.md` | — |
| `backend/AGENTS.md` | 9.8 KB | A | shorten → ≈8 KB | trim examples the code shows | 477.4 |
| `frontend/AGENTS.md` | 8.8 KB | A | shorten → ≈7 KB | same | 477.4 |
| `backend/CLAUDE.md`, `frontend/CLAUDE.md` | 11 B each | A | keep | `@AGENTS.md` pointers | — |
| `frontend/README.md` | 1.1 KB | A | delete | repeats `frontend/AGENTS.md` «Structure» and the commands of `agent-environment.md` | 477.2 |
| `e2e/README.md` | 14.2 KB | A | shorten → ≈5 KB | «Migration map» (old spec → suite, 0.x provenance) and «Further test cleanup» are history; keep rules, running, shards, setup | 477.4 |
| `.claude/agents/docs-sync.md` | 2.1 KB | A | keep, edit | drop its archive line (and in `.codex/agents/docs-sync.toml`) | 477.2 |
| `.claude/skills/release/SKILL.md` (+`.agents` copy) | 3.7 KB | A | keep, edit | drop the archive steps (plans, changelog) | 477.2 |
| `.claude/skills/new-module`, `new-setting` (+copies) | 2.3, 7.1 KB | A | keep | used by plan stages; true | — |
| `.claude/skills/m3-expressive/**` (+copies) | 723 KB | A | keep | vendored, licensed (`NOTICE.md`); read by section | — |

### `docs/` — plan, process, specs

| File | Size | Readers | Verdict | Reason | Step |
|---|---:|---|---|---|---|
| `docs/PLAN.md` | 14.6 KB | A | keep, edit | «How to use» loses the archive step; finished 1.0.0 stages go at the release | 477.2 |
| `docs/agent-environment.md` | 4.0 KB | A | keep, edit | layout line names `archive/`, `sketches/`, `notes/`; «Rarely needed reading» row of the 2026-10 redesign goes | 477.2 |
| `docs/writing.md` | 2.2 KB | A | keep | short, the single language rule | — |
| `docs/glossary.md` | 20.8 KB | A | shorten → ≈15 KB | the UI terms table is needed (no overlap with `writing.md`); drop version tags in headings («(0.11.0, ADR-0035)») and the one archive link; one-line meanings | 477.4 |
| `docs/design-system.md` | 101.9 KB | A | shorten → ≈75 KB | normative, almost no history (<2 %); cuts: M3 numbers restated from the `m3-expressive` skill (field, button, dialog specs — keep only where *ours* differs), SCSS and markup samples the gallery shows, the 3 pointers to `sketches/`; biggest: §1 tokens 13.5 KB, §9 fields 13.6 KB, §7 panes 10.9 KB, §10 lists 10.3 KB | 477.3 |
| `docs/operations.md` | 44.0 KB | Adm | shorten → ≈22 KB | backups, restore, reset, proxy and the admin page repeat wiki «Резервные копии», «Администрирование», «Прокси»; «Перед обновлением до 0.47.1» is obsolete after the V1 restart (476); keep command, data, security, logs, LiveKit, resources, maintenance | 477.3 |
| `docs/screens.md` | 2.8 KB | A | keep, edit | index of `screens/`; drops the `sketches/` pointer | 477.2 |
| `docs/modules/homework.md` | 30.1 KB | A | shorten → ≈20 KB | ≈40 provenance tags («since 0.14.1», «(339.1)») go; ADR links stay short (0040–0041, 0052, 0071) | 477.4 |
| `docs/modules/schedule.md` | 26.0 KB | A | shorten → ≈18 KB | ≈39 provenance tags go; «Unified repetition contract» (l. 304) retells ADR-0049 and the 0.29.0 migration — fold into Rules | 477.4 |
| `docs/modules/ai.md` | 19.7 KB | A | shorten → ≈13 KB | same (0006, 0039, 0042–0043, 0057, 0072) | 477.4 |
| `docs/modules/boards.md` | 18.7 KB | A | shorten → ≈12 KB | same (0028–0029, 0064) | 477.4 |
| `docs/modules/notifications.md` | 16.0 KB | A | shorten → ≈11 KB | same (0005, 0013, 0061) | 477.4 |
| `docs/modules/platform.md` | 15.1 KB | A | shorten → ≈11 KB | backup format 2 facts live in ADR-0075 and `operations.md` — link | 477.4 |
| `docs/modules/identity.md` | 14.2 KB | A | shorten → ≈10 KB | rules over history | 477.4 |
| `docs/modules/textbooks.md` | 12.8 KB | A | shorten → ≈9 KB | same | 477.4 |
| `docs/modules/meetings.md` | 8.8 KB | A | shorten → ≈6 KB | same (0030, 0060) | 477.4 |
| `docs/modules/billing.md` | 8.0 KB | A | keep | already compact | — |
| `docs/adr/README.md` | 24.4 KB | A | shorten → ≈12 KB | see the decisions | 477.4 |
| `docs/adr/0001…0075` (75 files) | 521 KB | A | keep as written | history of decisions, read only for «why»; only dead links become plain text: into `docs/archive/` (0023–0025, 0048, 0050) and to `notes/` (0068) | 477.2 |

### `docs/screens/` (one file per screen)

How each screen is built (route, parts, states). Routes spot-checked against `app.routes.ts`
(homework, students, payments, call, materials plans, family): all current.

| File | Size | Readers | Verdict | Reason | Step |
|---|---:|---|---|---|---|
| `homework`, `schedule`, `materials`, `students`, `today`, `family`, `settings`, `cabinet`, `call`, `admin`, `frame`, `notifications`, `payments` (13) | 74.8 KB | A | keep, edit | true; only the «board N» pointers to `sketches/` go (cabinet, homework, settings, students, today) | 477.2 |

### Obsolete folders

| File | Size | Readers | Verdict | Reason | Step |
|---|---:|---|---|---|---|
| `docs/archive/**` | 1.9 MB, 141 files | — | delete | plans 0.x, audits, the 2026-10 redesign: git and tag `v0.62.4` keep them | 477.2 |
| `docs/sketches/**` (README + 73 files) | 1.6 KB md, 808 KB | — | delete | boards of the shipped settings, homework, today and home redesigns; the canvases remain the source; pointers go from `screens.md`, 5 `screens/*.md`, design-system, `agent-environment.md`, `.ignore` | 477.2 |
| `docs/previews/loading-indicator/**` | 2.5 KB md, 100 KB | A | move the input, delete the rest | `frontend/scripts/loading-geometry.mjs` reads its `geometry.json`: move `geometry.json`, `generate-geometry.mjs`, `LICENSE`, `NOTICE` to `frontend/scripts/loading-geometry/`; the preview page (`index.html`, `preview.js`, README) goes — the indicator ships in `shared/ui/loading-geometry.ts` | 477.2 |
| `docs/notes/spacing-audit-2026-11-18.md` | 21.1 KB | — | delete | one-off audit of 0.57; its result is ADR-0068 and design-system §7 (ADR-0068's link becomes text) | 477.2 |
| `docs/assets/readme/README.md` | 4.3 KB | A | keep | how the README screenshots are made (`scripts/readme-*.mjs`); the site (477.7) reuses them | — |

### `docs/roadmap/`

Proposals for features after 1.0.0; `PLAN.md` Backlog points here. Read only when one is
scheduled, so they cost nothing until then.

| File | Size | Readers | Verdict | Reason | Step |
|---|---:|---|---|---|---|
| `README.md` | 2.9 KB | A | keep, edit | drop the list of released proposals (01, 05, 06, 07, 11) and its 6 links into the plan archive | 477.2 |
| `05-parent-access.md` | 6.1 KB | — | delete | shipped in 0.58.0 (`GUARDIAN`, ADR-0069) | 477.2 |
| `02-progress-report.md` | 5.7 KB | A | shorten → ≈3 KB | phase 1 shipped (teacher's period report, ADR-0072); keep only what is left (guardian view, scores) | 477.2 |
| `09-calls-waiting-recording.md` | 5.9 KB | A | shorten → ≈4 KB | «ученик ждёт» shipped (`CallCard.waiting`); keep history and recording | 477.2 |
| `03-lesson-packages`, `04-invoices`, `08-self-booking`, `10-spaced-repetition` | 5.7, 4.7, 4.7, 4.9 KB | A | keep | not built (ADR-0049 is lesson recurrence, not cards) | — |

### `docs/wiki/` (published to the GitHub wiki)

| File | Size | Readers | Verdict | Reason | Step |
|---|---:|---|---|---|---|
| `Install.md` | 7.8 KB | N, Adm | keep, check | read end to end on a clean machine; generated backup key | 477.5 |
| `Update.md` | 4.1 KB | Adm | shorten → ≈2.5 KB | «Перед обновлением до 0.47.1» obsolete; env list repeats `.env.example`; **missing**: no doc says that a 0.x database does not upgrade in place after the V1 restart (476) — say how a 0.x instance moves to 1.0.0 | 477.5 |
| `Backups.md` | 8.5 KB | Adm, T | keep, check | format 2, encryption, retention — the home of these topics for the administrator | 477.5 |
| `Admin.md` | 7.0 KB | Adm | keep | the admin page | — |
| `Proxy.md` | 3.0 KB | Adm | keep | short, single home | — |
| `Features.md` | 15.7 KB | N, T | keep | the full feature list; README and the site link it | — |
| `First-steps.md` | 7.8 KB | T | keep | — | — |
| `Schedule.md` | 18.4 KB | T | keep | user help; size follows the feature | — |
| `AI-assistant.md` | 14.8 KB | T | keep | same | — |
| `Messengers.md` | 11.8 KB | T | keep | same | — |
| `Boards.md`, `Calls.md`, `Parents.md` | 8.7, 5.9, 8.7 KB | T | keep | same | — |
| `FAQ.md`, `Settings.md`, `Home.md`, `_Sidebar.md`, `_Footer.md` | 4.9, 2.5, 2.5, 0.6, 0.4 KB | T | keep | navigation and short pages | — |
