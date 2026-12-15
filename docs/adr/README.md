# Architecture Decision Records

ADRs are the **history of decisions** (context → decision → consequences), written in Russian and
not rewritten afterwards. Current rules live in the specs; read an ADR only to learn *why*.

- Architecture and conventions — [`AGENTS.md`](../../AGENTS.md),
  [`backend/AGENTS.md`](../../backend/AGENTS.md), [`frontend/AGENTS.md`](../../frontend/AGENTS.md).
- UI — [`docs/design-system.md`](../design-system.md) (consolidates ADR-0015, 0017–0027, 0044–0046,
  0050).
- Modules — [`docs/modules/`](../modules).

A new ADR: next number, `NNNN-short-name.md`, sections «Контекст», «Решение», «Последствия», header
with «Статус», «Дата» and «Уточняет» / «Заменяет». Add a row below (status `active`, and mark the
ADRs it changes `amended by NNNN` or `superseded by NNNN`) and update the spec it changes in the
same commit.

| ADR | Decision | Status | Spec |
|---|---|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith on Spring Modulith | active | AGENTS.md §4 |
| [0002](0002-embedded-database.md) | H2 file mode, schema per module | active | AGENTS.md §4.2, backend |
| [0003](0003-authentication.md) | Invites, JWT, refresh-token rotation | amended by 0069 | [identity](../modules/identity.md) |
| [0004](0004-delivery-variants.md) | Two Docker Compose variants (split, single) | amended by 0031 | README |
| [0005](0005-notifications.md) | Notifications: inbox + outbox + channel adapters | amended by 0061 | [notifications](../modules/notifications.md) |
| [0006](0006-ai-integration.md) | AI module behind a provider-agnostic SPI | amended by 0057, 0074 | [ai](../modules/ai.md) |
| [0007](0007-frontend-stack-licensing.md) | Angular 21 + PrimeNG 21 (MIT), version caps | active | frontend |
| [0008](0008-schedule.md) | Schedule: series, requests, reminders, ICS, Google Calendar, off-time | active | [schedule](../modules/schedule.md) |
| [0009](0009-external-integrations.md) | Outbound proxy, integration settings | active | backend |
| [0010](0010-administrator-and-diagnostics.md) | ADMIN role, logs, request id, diagnostics | active | [platform](../modules/platform.md) |
| [0011](0011-groups-and-group-lessons.md) | Student groups and group lessons | active | identity, schedule, billing |
| [0012](0012-meetings-and-boards.md) | Telemost rooms; Холст boards | superseded by 0028, 0030 | — |
| [0013](0013-bot-dialogs.md) | Messenger bot dialogs (`ChatAction` SPI) | active | [notifications](../modules/notifications.md) |
| [0014](0014-portal-settings-reset-and-restore.md) | Portal name / URL, first-run setup, restore, full reset | amended by 0056, 0075 | [platform](../modules/platform.md) |
| [0015](0015-design-system-and-mobile.md) | Tokens, themes, portal colour, mobile, logo | amended by 0050 | design-system |
| [0016](0016-admin-settings.md) | Admin settings UI (`SettingsCatalog`) | amended by 0056 | [platform](../modules/platform.md) |
| [0017](0017-material-design-3.md) | Material Design 3 on PrimeNG | amended by 0019, 0023, 0027 | design-system |
| [0018](0018-component-rules.md) | One look per component type | amended by 0019–0026 | design-system |
| [0019](0019-material-3-expressive.md) | M3 Expressive; button colour = meaning | amended by 0022, 0023, 0025, 0026, 0044, 0045, 0046 | design-system |
| [0020](0020-lists-in-cards.md) | Segmented lists in cards | amended by 0044 | design-system |
| [0021](0021-single-column.md) | One column; steady buttons; word wrapping | amended by 0048 | design-system |
| [0022](0022-expressive-fields-menus-sheets.md) | Fields, menus, split button, bottom sheet | active | design-system |
| [0023](0023-status-colors-and-contrast.md) | Status colours, warning role, contrast | amended by 0034 | design-system |
| [0024](0024-accessibility.md) | Accessibility | amended by 0050 | design-system |
| [0025](0025-page-states.md) | Page states: loading, error, empty, feedback | active | design-system |
| [0026](0026-decision-buttons-and-dialogs.md) | Decision buttons and dialogs | amended by 0045, 0050 | design-system |
| [0027](0027-bottom-navigation.md) | Bottom bar: four sections and «Ещё» | amended by 0048 | design-system |
| [0028](0028-excalidraw-boards.md) | Excalidraw boards: kinds, members, scenes, backups, React island | amended by 0078, 0079 | [boards](../modules/boards.md) |
| [0029](0029-live-boards.md) | Live boards: WebSocket with a one-time ticket, relayed cursors and elements | active | [boards](../modules/boards.md) |
| [0030](0030-livekit-calls.md) | Built-in video calls on own LiveKit, rooms `tb-<ownerId>` | amended by 0060 | [meetings](../modules/meetings.md) |
| [0031](0031-split-variant-only.md) | Only the split variant; backend no longer serves the SPA | active | README, [operations](../operations.md) |
| [0032](0032-ready-images-and-installer.md) | Ready GHCR images (amd64 / arm64), `compose.yaml`, Caddy, `install.sh` | amended by 0062, 0063 | README, [operations](../operations.md) |
| [0033](0033-textbooks.md) | Textbooks module; PDF pages by PDFBox for homework and boards | amended by 0071, 0078 | [textbooks](../modules/textbooks.md) |
| [0034](0034-md3-colors-from-material-color-utilities.md) | MD3 colours from `material-color-utilities` (Fidelity from the portal colour) | active | design-system |
| [0035](0035-interface-languages.md) | Interface languages: typed TS dictionaries per module, language per device | active | design-system |
| [0036](0036-server-texts-in-the-users-language.md) | Server texts in the account's language; Java dictionary enums | amended by 0061 | [identity](../modules/identity.md), [notifications](../modules/notifications.md) |
| [0037](0037-backups-in-google-drive.md) | Backups in Google Drive (`drive.file`); `BackupExclusions` | amended by 0075 | [platform](../modules/platform.md), [boards](../modules/boards.md) |
| [0038](0038-files-sent-to-the-bot.md) | Files sent to the bot; payment receipts in `billing` | active | [billing](../modules/billing.md), [notifications](../modules/notifications.md) |
| [0039](0039-ai-reads-homework-sources.md) | AI reads homework sources via `textbooks::api`, `homework::api` | amended by 0072 | [ai](../modules/ai.md) |
| [0040](0040-interactive-homework.md) | Interactive HTML homework in a sandboxed frame | superseded by 0041 | — |
| [0041](0041-homework-without-kinds-board-link.md) | Homework without kinds; an assignment remembers its board | active | [homework](../modules/homework.md) |
| [0042](0042-ai-reads-picked-files.md) | AI reads files picked for an unsaved assignment (multipart) | active | [ai](../modules/ai.md) |
| [0043](0043-editable-system-prompts.md) | Editable system prompts of the AI assistant | active | [ai](../modules/ai.md) |
| [0044](0044-m3-expressive-alignment-2026-10.md) | M3 Expressive alignment: emphasized type, nested corners, dialog surface | amended by 0066, 0070 | design-system |
| [0045](0045-button-accent-and-medium-size.md) | Buttons: one accent; size M only for «Начать урок» | active | design-system |
| [0046](0046-material-symbols-rounded.md) | Material Symbols Rounded as a subset font | active | design-system |
| [0047](0047-video-links-and-transcripts.md) | Video by link with `[m:ss]` transcripts; YouTube captions by the server | amended by 0071 | [homework](../modules/homework.md), [textbooks](../modules/textbooks.md) |
| [0048](0048-panes-and-task-navigation.md) | Panes from expanded; task-based sections; phone ☰ instead of «Ещё» | active | design-system |
| [0049](0049-lesson-owned-repetition.md) | Lesson-owned repetition with immutable occurrence boundaries | active | [schedule](../modules/schedule.md) |
| [0050](0050-one-dialog-model.md) | One dialog model: `alert` / `form` / `sheet`, `<tb-dialog>` | active | design-system |
| [0051](0051-install-and-web-push.md) | Installable portal (service worker) and web push (VAPID) | active | [notifications](../modules/notifications.md) |
| [0052](0052-auto-checked-quizzes.md) | Auto-checked questions inside an assignment | active | [homework](../modules/homework.md) |
| [0053](0053-lesson-title-and-topic.md) | Lesson title (repeats) and per-lesson topic | amended by 0073 | [schedule](../modules/schedule.md) |
| [0054](0054-incomplete-questions-in-drafts.md) | Drafts keep incomplete questions; rules run on giving out | active | [homework](../modules/homework.md) |
| [0055](0055-student-tags.md) | Teacher-only student tags in `identity`; the frontend passes AI tags | active | [identity](../modules/identity.md) |
| [0056](0056-teacher-settings-in-the-portal.md) | Teacher settings in the portal; live administrator settings | amended by 0057 | [platform](../modules/platform.md) |
| [0057](0057-several-ai-providers.md) | Several AI providers and models, one default and one limit | active | [ai](../modules/ai.md) |
| [0058](0058-frontend-feature-directions.md) | Frontend feature directions: base / business / composition | active | [frontend/AGENTS.md](../../frontend/AGENTS.md) |
| [0059](0059-design-gallery.md) | Design gallery `/gallery` in development builds only | active | design-system |
| [0060](0060-livekit-without-server-sdk.md) | LiveKit without the server SDK: Nimbus JWT, Twirp over `OutboundHttp` | active | [meetings](../modules/meetings.md) |
| [0061](0061-modules-write-their-notifications.md) | Modules write their notices (`NoticeRequested`); `notifications` delivers | active | [notifications](../modules/notifications.md) |
| [0062](0062-native-runners-for-images.md) | Release images built on native runners per architecture | amended by 0063 | `.github/workflows/ci.yml` |
| [0063](0063-release-from-main.md) | A release is a merge of a new version to `main` | active | `.github/workflows/ci.yml`, skill `release` |
| [0064](0064-board-deletion-retention.md) | 30-day server-observed tombstones; no offline resurrection | active | [boards](../modules/boards.md) |
| [0065](0065-primeng-css-layer.md) | PrimeNG CSS in `@layer primeng`; our styles unlayered | active | design-system |
| [0066](0066-transition-choreography.md) | Transitions on M3 easing and durations: fades, slides by depth | active | design-system |
| [0067](0067-date-time-pickers.md) | Date and time fields on M3 pickers with typed entry | active | design-system |
| [0068](0068-page-rhythm.md) | Page rhythm: spacing tokens, padding and gap on the parent | active | design-system |
| [0069](0069-guardians.md) | Parents: role `GUARDIAN`, read-only `/api/guardian/**` | active | [identity](../modules/identity.md) |
| [0070](0070-dark-text-grade.md) | Dark-theme text grade −25 | active | design-system |
| [0071](0071-courses-lesson-plans-and-bank.md) | Courses, lesson plans and the bank; the lesson is the hub | active | [textbooks](../modules/textbooks.md), [schedule](../modules/schedule.md) |
| [0072](0072-ai-reads-the-period-journal.md) | AI period summary from the lesson and homework journals | active | [ai](../modules/ai.md) |
| [0073](0073-lesson-summary-not-sent.md) | Lesson summaries are not sent; no next-lesson topic | active | [schedule](../modules/schedule.md) |
| [0074](0074-retention.md) | Retention of read notices and old AI request rows | active | [notifications](../modules/notifications.md), [ai](../modules/ai.md) |
| [0075](0075-backup-format-2.md) | Backup format 2: blobs by hash, checked backups, encrypted Drive copies | active | [platform](../modules/platform.md) |
| [0076](0076-backup-checks-new-blobs.md) | A backup checks only the blobs of its new files; a restore checks all | active | [platform](../modules/platform.md) |
| [0077](0077-stability-of-1x.md) | What 1.x keeps stable: upgrades, backup format 2, `TEACHERBOX_*` variables | active | [platform](../modules/platform.md) |
| [0078](0078-teacher-pdf-viewer.md) | In-portal teacher PDF viewer: self-hosted PDF.js, `Range` streaming, `BroadcastChannel` insert, client PNG crop | active | [textbooks](../modules/textbooks.md), [boards](../modules/boards.md) |
| [0079](0079-board-embeds-and-media.md) | Board links and safe embeds: `http(s)` links, CSP video hosts, role-resolved portal audio/video | active | [boards](../modules/boards.md) |
