# Roadmap proposals

Detailed implementation plans for features that are **not scheduled yet** (written 2026-10-26). Each file is one feature, self-contained, so a fresh session can start from it.

How to use:

- A plan here is a proposal. Before work starts, settle its «Decisions for the teacher» with the
  user, then move its stages into `docs/PLAN.md` as a release section with global stage numbers
  (the next free number after the active plan) and delete or shorten the file here.
- Stages below are lettered (`A`, `B`, …) and substeps numbered inside them (`A.1`); tags as in
  PLAN.md: **B** backend, **F** frontend, **D** docker/infra.
- Entry points are real files and classes as of 2026-10; check them before relying on them.
- Every plan follows AGENTS.md: module isolation (§4.2), tests first, help articles in every
  language, `docs/wiki/` for what users see, an ADR for an architecture change.

| # | Feature | Modules | Size | ADR | Depends on |
|---|---|---|---|---|---|
| 02 | [Student progress report](02-progress-report.md) | schedule, homework, billing, frontend | L | yes | 01 (soft) |
| 03 | [Lesson packages](03-lesson-packages.md) | billing, notifications | L | yes | — |
| 04 | [Invoices with a payment QR](04-invoices.md) | billing, notifications | M | yes | 03 (soft) |
| 08 | [Self-booking of free slots](08-self-booking.md) | schedule, notifications | L | yes | — |
| 09 | [Calls: history and recording](09-calls-waiting-recording.md) | meetings, notifications, docker | L | yes | — |
| 10 | [Spaced repetition](10-spaced-repetition.md) | new module `practice`, ai | XL | yes | — |

Sizes: S — one session, M — 2–3 substeps, L — a release of its own, XL — two releases.

Suggested order: 02 → 03 → 04 → 08 → 09 → 10.
