# notifications

Cabinet inbox, messenger delivery (Telegram, VK, MAX), web push, messenger bot dialogs, broadcasts.
Depends on: `shared`, `identity::api` (recipients and their languages). Schema `notifications`.
ADRs: [0005](../adr/0005-notifications.md), [0009](../adr/0009-external-integrations.md),
[0013](../adr/0013-bot-dialogs.md), [0051](../adr/0051-install-and-web-push.md),
[0061](../adr/0061-modules-write-their-notifications.md).

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Rules** (notice flow, guardians, delivery, bot, web push; start here), **Contract, data, REST**,
**Frontend**.

## Rules

- **Modules write their notices** ([ADR-0061](../adr/0061-modules-write-their-notifications.md)). A
  module publishes `shared.notice.NoticeRequested` in the transaction of the change: recipient,
  kind, texts in every language (`NoticeText`: title and body, the same in the inbox and messengers,
  never an address), the portal link, the bot subject (`ChatSubject`), the room address and
  `guardiansOnly` (a notice about a student for their guardians only — billing sets it while «Оплаты
  видит только родитель» is on). `NoticeListener` (`@ApplicationModuleListener`: after the commit,
  in its own transaction, kept in the event registry until done) hands it to
  `NotificationService.notify(NoticeRequested)`, which picks the text in the recipient's language
  (`UserDirectory.language`), writes the **inbox** record and an outbox **delivery** per connected
  and enabled channel. A stored notification keeps the language it was written in. The notice id is
  the inbox id: a redelivered notice notifies once. `notifications` holds only its own texts
  (`NotificationMessages`: «Открыть» / «Подключиться», the connect reminder, the test message;
  `BotMessages`). What each module writes — its doc, section «Notices».
- **Kinds and preferences:** `NoticeRequested.kind` is a `NotificationKind` name; modules declare
  kinds as enums implementing `shared.notice.NoticeKind` (`ScheduleNoticeKind`,
  `HomeworkNoticeKind`, `BillingNoticeKind`, `MeetingNoticeKind`, `IdentityNoticeKind`, platform's
  `BackupNoticeKind` — topic `ACCOUNT`); `NoticeKindsTests` compares both sides; an unknown kind is
  refused and the publication stays incomplete. Preferences per topic (`Preferences`,
  `NotificationTopic` by kind): `MESSAGE` (the teacher's own message) cannot be muted.
- **Guardians** ([ADR-0069](../adr/0069-guardians.md)): after the student's own record (skipped for
  `guardiansOnly`) a notice about a current student is copied to each of their non-deactivated
  guardians (`identity::api.Guardians.guardiansOf`) whose category of the kind is on.
  `GuardianCategory.of(kind)`: `PAYMENTS` (`LESSON_RECORDED`, `LESSON_CANCELLED`,
  `PAYMENT_RECORDED`, `PAYMENT_VOIDED`), `LESSONS` (`SCHEDULE_REMINDER`, `_LESSON_PLANNED`,
  `_MOVED`, `_CANCELLED`, `_REQUEST_ANSWERED`), `HOMEWORK_DEADLINES` (`HOMEWORK_DUE_SOON`,
  `HOMEWORK_REMINDER`), `REVIEWED_WORK` (`HOMEWORK_REVIEWED`); other kinds reach the student only.
  All four are on until switched off (`guardian_preferences`; off — neither inbox nor messengers).
  The copy is in the guardian's language, its title starts with the child's first name («Петя ·
  Занятие перенесено»), its link is the child's family page (`/cabinet/schedule?lesson=1` →
  `/family/<studentId>/schedule?lesson=1`; `homework`, `billing` alike; any other → the child's
  home); no bot buttons, no room. Its id is derived from the notice and the guardian
  (`guardianNoticeId`), so redelivery notifies each guardian once. Quiet hours and muted topics are
  the guardian's own. A guardian uses messengers and the bot while they have a current child
  (`mayUseMessengers`; `ChatUser` with `Role.GUARDIAN`); the bot's help leads to `/family/<first
  child>/help/bot`; guardian bot actions — «Расписание детей», «Баланс», «Перенести занятие»,
  «Отменить занятие» (`GET /api/teacher/notifications/bot` lists them in `guardianMenu`).
- **Retention** ([ADR-0074](../adr/0074-retention.md)): nightly `NotificationsHousekeeping` deletes
  read notices older than a year with their deliveries; unread ones stay.
- **Links in messengers are buttons:** the text is the title and the body; the portal page goes as
  «Открыть» (`Portal.link`), a video room as «Подключиться» (`NoticeRequested.joinUrl`), then the
  bot's action buttons. The inbox shows the same text and a tap on the row opens the link; `/help`
  has a «Справка» button. A messenger that refuses link buttons (Telegram with a portal on a local
  address) gets the message again with «Открыть: https://…» in the text
  (`OutgoingMessage.linksInText`, in `DeliveryDispatcher` and `MessengerPolling`).
- **Delivery:** `DeliveryDispatcher` sends with backoff (30 s … 1 h,
  `TEACHERBOX_NOTIFICATIONS_MAX_ATTEMPTS`, live administrator setting); permanent errors (4xx except
  429, VK "no access") fail at once. After a temporary failure the rest of that messenger's batch
  waits for the next run, so a hung API costs one read timeout per run. Deactivated students get the
  inbox only.
- **Channels** — SPI `MessengerChannel`: Telegram (Bot API, long polling; the token is the
  teacher's, the proxy `TEACHERBOX_NOTIFICATIONS_TELEGRAM_PROXY` and the address are live
  administrator settings: the saved bot restarts on change), VK (community messages), MAX (Bot API).
  Env tokens win over UI settings. HTTP/1.1 with `Content-Length`; tokens scrubbed from errors.
- **Polling** (`MessengerPolling`): one virtual thread per messenger; a restart or a stop interrupts
  the thread only while it waits (`Poller.waiting`); the interrupt flag is cleared before the
  answers, which touch the database (an interrupt during H2's file I/O closes the whole database,
  [ADR-0002](../adr/0002-embedded-database.md)). A thread stopped while answering finishes the
  batch.
- **Linking:** one-time code (8 chars, 15 min, SHA-256 stored), deep link `t.me/<bot>?start=<code>`
  / `max.ru/<bot>?start=<code>`, typed to the VK community; `/stop` unlinks. One messenger account
  may serve several recipients.
- **Bot dialogs** ([ADR-0013](../adr/0013-bot-dialogs.md)): `ChatEngine` collects
  `shared.chat.ChatAction` beans from all modules: role menu, `/menu`, `/cancel`, `/help`; dialog
  state in `chat_dialogs` (30 min); buttons carry only a token, values in `chat_buttons`, one press
  consumes the set; notices may carry action buttons; teacher changes audited (`AuditLog.bot`); the
  teacher can turn bot control off (`chat_settings`).
- **Files sent to the bot** ([ADR-0038](../adr/0038-files-sent-to-the-bot.md)): adapters turn a
  photo or a document into `IncomingFile` (caption = text; Telegram `getFile`, VK `photo` / `doc`,
  MAX `image` / `file`); `ChatEngine` downloads it (≤ 20 MB) only for the first available action
  with `takesFiles` (now only `billing` receipts), ending any dialog; otherwise the bot says it does
  nothing with files.
- **Bot language** ([ADR-0036](../adr/0036-server-texts-in-the-users-language.md)): the language of
  the account the chat acts for (`ChatUser.language`; `ChatAction.title(Language)`,
  `shared.chat.ChatKit` / `ChatText` / `ChatPicker`); a chat without an account — the teacher's;
  typed words of both languages work («меню» / «menu», «да» / «yes»). Telegram's command menu is
  published per `language_code`, Russian by default.
- Broadcasts and «напомнить подключить» for the teacher. Broadcast recipients: explicit students and
  active groups resolve to a deduplicated snapshot; empty — all; a non-empty selection resolving to
  no student is rejected. `MessengerIntegrationCheck` for diagnostics.
- **Web push** (`webpush/`, [ADR-0051](../adr/0051-install-and-web-push.md)): `WebPushCrypto` (RFC
  8291 `aes128gcm` on JDK crypto; a device key off the curve is refused), `Vapid` (RFC 8292 ES256),
  `VapidKeyStore` (the pair is made on first start in `webpush_keys`, kept in backups; the private
  key never leaves the store), `WebPushSender` (JDK `HttpClient`, `https` only; 2xx `SENT`, 404 /
  410 `GONE`, 429 / 5xx / no connection `RETRY`, other `REJECTED`). Optional
  `TEACHERBOX_NOTIFICATIONS_WEBPUSH_SUBJECT` is the VAPID `sub` (the portal address when empty).
  `push_subscriptions` — one row per browser of a user (the endpoint is unique and a secret: never
  in logs, views or admin answers). `ChannelType.WEB_PUSH` (`isMessenger()` false: no bot, link code
  or health). `notify` schedules one `WEB_PUSH` delivery per subscription under the same
  `Preferences`; `PushChannel` reads the inbox record and sends `{notification:{title, body, icon,
  badge, tag, data:{url, onActionClick}}}` (`icon` — transparent `/push-icon.png`, so Android draws
  no letter avatar; `badge` — `/push-badge.png`; urls via `Portal.link`, TTL one day). A gone device
  is deleted and the delivery ends `SENT`; 429 / 5xx retry with the queue backoff; other 4xx fail.
  `failures` counts failures, a success resets it; housekeeping deletes subscriptions that failed
  and took nothing for 30 days. «Отключить» deletes the subscription. `PushSubscriptionService`
  validates an `https` endpoint and the keys (65 and 16 bytes, base64url) and checks ownership
  (another user's id — 404).

## Contract, data, REST

No `api` package: nothing depends on `notifications`.

Tables: `inbox`, `deliveries`, `preferences`, `channel_settings`, `channel_links`, `link_codes`,
`broadcasts`, `chat_dialogs`, `chat_buttons`, `chat_settings`, `webpush_keys` (one row),
`push_subscriptions`, `guardian_preferences` (switched-off categories).

- `/api/me/notifications/**` — inbox (newest first, `?read=true|false`, `total` counts the filtered
  ones), unread count, read, preferences; `/api/me/channels/**` — link code, unlink.
- `/api/teacher/notifications/**` — status, summary, students, `students/{studentId}` (messengers
  and failed deliveries for the student card, deactivated included, unknown → 404), broadcast,
  remind-connect, `channels`, `bot`.
- `GET|PUT /api/guardian/notifications/preferences` — `{"disabledCategories": [...]}` of `PAYMENTS`,
  `LESSONS`, `HOMEWORK_DEADLINES`, `REVIEWED_WORK`; the guardian's inbox, quiet hours and messengers
  are the common `/api/me/**`.
- `/api/admin/notifications/deliveries` (failed, without texts; retry),
  `/api/admin/notifications/push` (counts of devices and failing ones only).
- `GET /api/me/push/key` (public VAPID key), `GET|POST /api/me/push/subscriptions` (own devices;
  POST takes `PushSubscription.toJSON()`, the same endpoint again updates it), `DELETE
  /api/me/push/subscriptions/{id}` (teacher and students; administrator 403).

## Frontend

`features/notifications/` has no page:

- `sheet/notifications-sheet-content.ts` — the bell's sheet (bell in `core/notifications`;
  shadowless with a transparent scrim on compact): the teacher's tabs «Входящие» / «Отправленные»,
  the student's inbox; header and tab bar fixed, the content scrolls. `inbox/` — unread on top,
  «Прочитанные» folded and loaded when opened, each part with «Показать ещё».
- `teacher/messengers-settings-panel.ts` = Settings «Мессенджеры» (failed deliveries, bots, bot
  abilities, students as «5 из 7»); `teacher/new-message-dialog.ts` — a new message through
  `NEW_MESSAGE_DIALOG` («Создать › Сообщение», «Написать ученикам»); the bot wizard.
- `account/notifications-section.ts` — «Уведомления» of «Мой аккаунт»: «Куда присылать» (messengers,
  devices, «Это устройство» → «Подключить», a switch per device) and «Что присылать» with quiet
  hours. `channels/` — the connect code; `student/connect-messenger-card.ts` on the home (and the
  `remindToConnect` link) leads there.
- `core/push/web-push.ts` (`WebPush` on `SwPush`): permission asked only from a click; an iPhone tab
  not on the Home Screen gets a hint. `push/push-onboarding-card.ts` on the home («Не сейчас» hides
  it on this device). Without HTTPS or a service worker `supported` is false and the card explains.
  nginx serves `ngsw*.js` / `ngsw.json` with `no-cache`. E2E
  `e2e/tests/notifications/web-push.spec.ts`; real delivery through Google / Mozilla / Apple is a
  manual check.
