# ai

LLM features for the teacher: homework draft, quiz questions draft, review draft, lesson summary
draft, lesson plan draft and period summary. Depends on: `shared`, `textbooks::api`,
`homework::api` — sources of a draft ([ADR-0039](../adr/0039-ai-reads-homework-sources.md));
`schedule::api`, `homework::api`, `textbooks::api` — a student's period
([ADR-0072](../adr/0072-ai-reads-the-period-journal.md)); other texts come from the frontend.
Schema `ai`. ADRs: [0006](../adr/0006-ai-integration.md),
[0009](../adr/0009-external-integrations.md), [0057](../adr/0057-several-ai-providers.md).
**Load the `claude-api` skill before changing LLM code.**

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Rules** (providers, limits, prompts; start here), **Drafts** (each feature's request and answer),
**Data, REST**, **Frontend**.

## Rules

- **Providers and models** ([ADR-0057](../adr/0057-several-ai-providers.md)): `ai.providers` (kind,
  name 1–60, API key, base URL, proxy, position, version), `ai.models` (model id 1–120 unique per
  provider, label 1–60, effort, fallbacks, max tokens, timeout, position, version; removed with
  their provider) and `ai.settings` (one row: default model, monthly token limit; a removed default
  becomes `null` — AI off, the UI hides AI features). `LlmClients.forModel(id)` / `forDefault()`
  give a `ModelClient` (provider, model, `LlmClient`); clients are kept per provider and rebuilt
  when the provider's or model's version or the proxy in force changes. A provider that cannot be
  called (no key, no address, a bad proxy) gets a client whose calls fail with the reason.
- **Model per request:** every draft endpoint takes an optional `modelId`; none — the default model
  (none configured — 422 `ai.disabled`). An unknown or removed model is 409 `ai.model.unknown` with
  `defaultModelId` and `defaultModel` (its label) when a default exists; nothing is sent or logged.
- **Connections** (`application.AiProviders`): a new one needs what its kind needs (a key —
  `ai.provider.key-required`; an OpenAI-compatible address — `ai.provider.address-required`; a
  usable proxy); its name defaults to the kind's. The key is write-only: views carry `keySet` and
  `keyEnding` (last 4 characters, only for keys of 12+); `PUT` keeps the key unless a new one or
  `removeKey` comes; the kind never changes. A check asks the provider for its models
  (`LlmClient.models()`, no tokens; a probe client from `LlmClients.probe`, closed after) on save or
  on request; the last result (`UNCHECKED` / `OK` / `FAILED` + message) is kept in memory for the
  provider's version. A connection holding the default model is not deleted
  (`ai.provider.holds-default`, 409); a model id is unique in its connection
  (`ai.model.duplicate`); the first model added with no default becomes the default.
- **Adapters** — SPI `LlmAdapter` per `ProviderKind` (its defaults: model, address, key required):
  `anthropic/` (official Java SDK, structured outputs, server-side fallbacks per model), `openai/`
  (OpenAI-compatible `/chat/completions` on `RestClient`, JSON Schema in `response_format`; base URL
  required), `gemini/` (via the OpenAI-compatible endpoint; needs a proxy from Russia),
  `openrouter/` (`https://openrouter.ai/api/v1`, default `openrouter/auto`,
  `provider.require_parameters: true` so the schema is never silently ignored, header
  `X-OpenRouter-Title: Teacher Box` and no referer — it would publish the portal's address),
  `deepseek/` (`https://api.deepseek.com`, default `deepseek-flash`, `JSON_OBJECT`).
- **Answer format** (`OpenAiCompatibleLlmClient.AnswerFormat`): `JSON_SCHEMA` —
  `response_format: json_schema`; `JSON_OBJECT` — `json_object` with the schema appended to the
  system prompt. A `JSON_SCHEMA` client switches to `JSON_OBJECT` for good after a 400 that names
  `response_format`.
- **Proxy:** the provider's own, else the administrator's live `TEACHERBOX_AI_PROXY`
  (`AiProperties`, read per request).
- Responses are always drafts the teacher edits. Refusals are handled before reading the answer;
  output is validated against the schema (tolerant of Markdown wrapping).
- **Monthly token limit** (`monthly_token_limit`, default 2 000 000, `0` = unlimited; input + output
  for all models, instance time zone): over it requests are rejected before calling the provider.
- **Usage:** `UsageReport.models` — `ModelUsage {modelId, label, provider, removed, requests,
  inputTokens, outputTokens}` for models with requests in the month: configured ones in their order,
  then removed ones (most tokens first, labelled by the model the provider answered with; `modelId:
  null` for requests logged before models had ids). `usage` returns the first page of the log
  (`recent`, `moreRecent`), `GET requests?month&offset` the next (`RequestPage {items, hasMore}`,
  pages of 10), for the teacher and the administrator.
- `ai.requests` stores metadata only (feature, provider kind, model, `model_id`, status, tokens,
  duration, error) — never texts, source names or context.
- **Retention** ([ADR-0074](../adr/0074-retention.md)): the nightly `ZonedJob` `ai-housekeeping`
  (04:40, `AiUsage.foldOldMonths`) folds whole months older than 12 full months (`RETENTION_MONTHS`,
  fixed) into `ai.usage_months` — requests and tokens per month, feature and model — and deletes
  their rows in one transaction; idempotent. `usage` sums the log and the totals; an old month has
  no `recent`. No cost is kept.
- **Prompt library** (`PromptLibrary`, `ai.prompts`): saved prompts — title 1–100, text 1–4000;
  listed by title, optimistic locking; kept whether the AI is configured or not.
- **System prompts** (`SystemPrompts`, `ai.system_prompts`,
  [ADR-0043](../adr/0043-editable-system-prompts.md)): the teacher rewrites the system prompt of a
  feature (`HOMEWORK_DRAFT`, `QUIZ_DRAFT`, `REVIEW_DRAFT`, `LESSON_SUMMARY`, `LESSON_PLAN`,
  `PERIOD_SUMMARY` — `ck_system_prompts_feature`; 1–10000 characters, `ai.system-prompt-invalid`); a
  feature without a row uses its resource `<feature>.system.vN`. The text goes to the model as is
  (no placeholders). Optimistic locking — the default has version 0; `DELETE` returns to it. User
  prompts (`*.user.*`, with `<request>` / `<answer>`) are versioned resources.
- **Diagnostics** (`AiIntegrationCheck`, `AiProviders.diagnose`): every connection, no tokens, one
  line each «ИИ (<provider>)», numbered («ИИ (anthropic, 2)») when several share a kind — no names.
  Pings the connection's default model, else its first; without models asks for the list
  («Подключение отвечает, моделей в нём пока нет»). No connection — one `NOT_CONFIGURED` line. Does
  not change the teacher's check state.
- **Student context** ([ADR-0055](../adr/0055-student-tags.md)): `context` — up to 10 `{name ≤ 60,
  value ≤ 120}` (non-blank; 400 beyond) in `homework-draft`, `quiz-draft`, `lesson-plan` (also in
  `brief`), `review-draft`, `period-summary`. The frontend collects the recipients' tags marked
  «Учитывать в ИИ», several values joined as «7 · 8»; `ai` does not depend on `identity`.
  `AiAssistant` renders `name: value` lines through `student-context.v1` into `{{students}}` at the
  top of the user prompt, between `<students>` tags as data, with «defaults; the teacher's request
  wins» — in the user prompt, so a rewritten system prompt keeps it. No context — no block.
- **Tests:** the Anthropic adapter against a local HTTP server (the SDK uses OkHttp);
  OpenAI-compatible — `MockRestServiceServer`. Module tests run on `FakeProvider` (`FakeLlmClient`).
  E2E (`e2e/tests/ai/providers.spec.ts`) uses `e2e/ai-mock`, an OpenAI-compatible server added as a
  connection by REST.

## Drafts

No draft is saved by `ai`; the editor shows it.

- **Homework** (`POST homework-draft` `{prompt ≤ 4000, title?, sources?, context?}`, prompts
  `homework-draft.system.v4`, `.user.v4`) → `{title, description}` — Markdown with numbered tasks
  ([ADR-0041](../adr/0041-homework-without-kinds-board-link.md)).
- **Sources** (`DraftSources`): up to 5 of `{type: TEXTBOOK, id, pages?}` (`Textbooks.content`,
  blank pages — the whole PDF; a picture — `Textbooks.file`), `{type: FILE, assignmentId, id}`
  (`AssignmentFiles.file`) and `{type: VIDEO, title?, url, transcript}`
  ([ADR-0047](../adr/0047-video-links-and-transcripts.md); the transcript the frontend has →
  `text/plain` «Расшифровка видео «title» (url)»; the prompt asks for the `[m:ss]` of each
  fragment). PDF or png / jpeg / webp / gif only (`ai.source-unsupported`), at most 20 pages and 20
  MB (`ai.source-too-large`), missing — 404 `ai.source-not-found`. Files of an unsaved assignment
  ([ADR-0042](../adr/0042-ai-reads-picked-files.md)): the same endpoint as `multipart/form-data` —
  part `brief` (the JSON) and parts `files` (`DraftSources.Upload`, same types and limits, counted
  among the 5; nothing stored). `LlmRequest.sources` go before the prompt: Anthropic — `document`
  (titled) and `image` blocks; OpenAI-compatible — `image_url` data URIs, a PDF drawn page by page
  by `PdfPictures` (PDFBox, 100 dpi), a text as a text part.
- **Quiz questions** (`POST quiz-draft`, JSON or multipart as above, prompts `quiz-draft.system.v1`,
  `.user.v2`, [ADR-0052](../adr/0052-auto-checked-quizzes.md)) → `{questions: [...]}` of the six
  types, passed through `homework::api.QuizDrafts`, which applies the save rules and drops what
  fails (no valid question — an empty list).
- **Review** (`POST review-draft` `{title ≤ 200, description ≤ 20000?, answer ≤ 20000, context?}` →
  `{comment, grade?, accept}`, prompts `review-draft.system.v1`, `.user.v2`): the answer goes
  between `<answer>` tags as data.
- **Lesson summary** (`POST lesson-summary` `{topic ≤ 200?, words ≤ 2000?, planTitle ≤ 200?,
  assignmentTitles[≤ 20]?}` → `{summary}`, prompts `lesson-summary.system.v1`, `.user.v2`): a short
  Markdown «Что прошли» from the topic, the lesson's assignment titles and the teacher's words
  (between `<words>` tags); the topic or the words must be non-blank. With `planTitle`,
  `lesson-summary-plan.v1` asks only for what went differently, and an empty `summary` means all by
  the plan (no 422). Only the Telegram/VK/MAX bot uses it (the portal's lesson card has no draft
  since 488.1).
- **Lesson plan** (`POST lesson-plan` `{prompt ≤ 4000, courseName ≤ 100?, lesson? {topic ≤ 500?,
  previousSummary ≤ 4000?}, sources?, context?}`, JSON or multipart; prompts
  `lesson-plan.system.v1`, `.user.v1`, the lesson through `lesson-context.v2` between `<lesson>`
  tags) → `{title ≤ 200, body ≤ 20000, textbooks: [{source, textbookId, pages}]}`: `body` — Markdown
  (goal, stages with minutes, video `[m:ss]`, a homework idea). The user prompt lists the PDF
  textbook sources by index with the pages sent (`DraftSources.materials`, `SentPages`);
  `AiAssistant` keeps an entry only if `source` is such a textbook and every page
  (`PageRanges.parse`) was sent; entries of one textbook are merged and normalized (`1-3, 7`).
- **Period summary** ([ADR-0072](../adr/0072-ai-reads-the-period-journal.md); `POST period-summary`
  `{studentId, from, to, prompt ≤ 4000?, context?}` → `{summary ≤ 20000}`): the days `[from, to]` of
  the teacher's zone, at most 6 months (422 `ai.period-invalid`). `PeriodFacts` reads
  `LessonJournal.ofStudent` → `LessonPlans.find(planIds)` (title, textbook pages, video titles — no
  body, no transcript) → `HomeworkJournal.ofStudent`; one line per lesson (date and time, minutes,
  group, title, topic, outcome, plan, «Что прошли» ≤ 1000 — with a plan «Не по плану: …» or,
  attended with nothing written, «Прошли по плану») and per task (given, due, on time or late,
  status, grade, review comment ≤ 500); at most 60 lessons and 60 tasks, newest kept. Nothing in the
  period — 422 `ai.period-empty`, no call. Prompts `period-summary.system.v1` (sections «Что
  прошли», «Задания», «Получается», «Трудности», «Что дальше») and `.user.v1` (`<lessons>`,
  `<homework>`, `<request>`; no wishes — `—`).

## Data, REST

`requests`, `usage_months`, `prompts`, `system_prompts`, `providers`, `models`, `settings` — all in
the full reset.

`/api/teacher/ai/**`: status, usage (with `models`), requests, the six draft endpoints, `prompts`
CRUD, `system-prompts` list / `PUT` / `DELETE` by feature; `providers` — list,
`POST /providers/check` (an unsaved connection: state and models), `POST` (saved and checked, 201),
`PUT /{id}`, `POST /{id}/check`, `DELETE /{id}`; `/providers/{id}/models` — `POST`,
`PUT /{modelId}` (with `version`), `DELETE /{modelId}`, `PUT /order` (every model once),
`GET /available` (the provider's list with `added`; 422 `ai.provider.unavailable`); `GET` / `PUT
settings` (default model, monthly limit, versioned). `/api/admin/ai/**`: status, usage, requests —
metadata; `providers` — kind, `keySet`, check state, number of models; no keys, names, addresses or
proxies.

## Frontend

`features/ai/`, embedded via `parts.ts`:

- `homework-ai-panel.ts` — the editor's assistant (request, «Промпты» menu with search and
  «Сохранить запрос как промпт», «Опереться на» popover, draft with «Заменить» / «Вставить в конец»
  / «Отбросить», «Ещё раз»); the switch «Что готовить» — «Задание» or «Вопросы» (same request and
  sources; «Добавить в конец» / «Заменить все»; disabled with a hint once students started the
  quiz). The pane layout and `HomeworkAiState` — [homework.md](homework.md) «Frontend».
- `ai-settings-panel.ts` = Settings «ИИ-помощник» (`/teacher/settings/ai`): usage by model with the
  limit, the request log with «Показать ещё»; `ai-setup.ts` (connections and settings the cards
  share), `ai-connections-card.ts` (connections with nested models and the default radio),
  `ai-provider-dialog.ts` (two steps), `ai-model-dialog.ts`, `prompt-library-card.ts`
  (`#prompt-library`), `system-prompts-card.ts` («Изменён», «Вернуть стандартный» in the dialog's
  «⋮»).
- **Model choice:** `model-choice.ts` (`AiModelChoice`, root) reads the connections once (Settings
  make it reread on leaving), keeps the device's choice in `localStorage` (`tb.ai.model`; the
  default is not stored) and sends it as `modelId` through `send(...)`; a removed model, a failed
  connection (kept) or a 409 `ai.model.unknown` (forgotten, list reread, request resent without
  `modelId`) falls back to the default. `ai-model-pick.ts` (`tb-ai-model-pick`) — the select beside
  the AI action, hidden with one model.
