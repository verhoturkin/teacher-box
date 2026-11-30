# 02. Student progress report

Status: phase 1 shipped (the teacher's period report, ADR-0072: attendance, homework, lessons).
Left: numeric scores and the guardian view. Size: M. ADR: yes — scores in homework. Depends on:
05 (shipped as `GUARDIAN`, ADR-0069) for phase 2.

## Goal

Add scores and their trend to the report, and let the parent open it in the portal.

## Current state that matters

- Homework grade is free text: `homework.tasks.grade varchar(20)` — no trend can be drawn from it.
- The report follows the student card pattern: the frontend composes module endpoints; no module
  reads another module's data.

## Decisions for the teacher

1. Score scale: an optional number on review with a portal-wide scale — «1–5», «1–10», «0–100 %»
   or «нет оценок» (settings «Задания»). The free-text grade stays as the comment line.
2. Phase 2 visibility: does the parent see the report live, or only a snapshot the teacher sends?

## Design

- `homework`: `tasks.score smallint null`, `tasks.score_scale varchar(10) null` (the scale at the
  time of the review, so a scale change does not rewrite history); portal setting
  `homework.score_scale` in the module's own settings table; `ReviewService.review` accepts
  `score`, validated against the scale.
- The homework report gains `averageScore` and `scores: [{date, title, score, scale}]`; a simple
  SVG line of scores (`dataviz` guidance, design-system colour roles).
- Phase 2: the report endpoints under `/api/guardian/students/{id}/…` with `GuardianAccess.require`,
  and the page in the guardian's cabinet.

## Stages

- [ ] **A.1** ADR (Russian) + migration, setting storage, `ReviewService` validation
  (`homework.score-invalid`), `HomeworkReviewed` carries `score`; tests incl. scale change keeping
  old scores.
- [ ] **A.2** `homework/teacher/review-form.ts`: score control by scale, settings card «Оценки» in
  the «Задания» category; student task page shows the score. Help articles, wiki,
  `docs/modules/homework.md`.
- [ ] **B.1** Scores in the report and its chart; E2E: two reviewed works with scores → numbers on
  the page.
- [ ] **C.1** Guardian endpoints and the guardian cabinet page, guardian ≠ guardian-of → 404 tests.

## Risks and out of scope

- Score averages across a scale change: average only scores of the current scale, show the count.
- Not a gradebook for schools: no weighted categories, no terms.
