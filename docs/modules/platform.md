# platform

Infrastructure: security, HTTP errors, migrations bootstrap, file storage, backups and restore, full reset,
portal settings, admin sections and diagnostics. Depends on: `shared`; knows no business module
(it collects SPI beans). Schema `platform`. ADRs: [0002](../adr/0002-embedded-database.md),
[0004](../adr/0004-delivery-variants.md), [0010](../adr/0010-administrator-and-diagnostics.md),
[0014](../adr/0014-portal-settings-reset-and-restore.md), [0016](../adr/0016-admin-settings.md),
[0056](../adr/0056-teacher-settings-in-the-portal.md). Operations
guide for people — [`docs/operations.md`](../operations.md) (Russian).

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):

- **Parts** — one bullet per package (security, web, core, storage, portal, backup, settings,
  admin…); find the package you touch.
- **Data** — tables of the `platform` schema.
- **Frontend** — admin screens.

## Parts

- `security/` — Spring Security 7 resource server (JWT HS256, `TEACHERBOX_SECURITY_JWT_SECRET`), role rules by
  prefix (root AGENTS.md §4.3), auth rate limit. `ADMIN` reaches only `/api/admin/**`, `/api/me`,
  `/api/me/password`, `/api/me/language`; `GUARDIAN` (ADR-0069) — `/api/guardian/**` and, of the
  cabinet, those three plus `/api/me/avatar`, `/api/me/notifications/**`, `/api/me/channels/**`,
  `/api/me/push/**`; the rest of `/api/**` — `TEACHER` and `STUDENT`. Enforced here, not in
  controllers. `EndpointRolesTest` walks every handler mapping and compares the roles that pass the
  URL rules (`WebInvocationPrivilegeEvaluator`) with the checked-in
  `src/test/resources/security/endpoint-roles.txt`: a new endpoint fails until it is listed.
- `web/` — `ProblemDetailsAdvice` (domain errors → RFC 9457 with `requestId`), `X-Request-Id` in MDC and
  response, `/api/client-errors` (browser errors, rate-limited). The SPA is served by nginx (ADR-0031).
- `core/` — auto-configuration, `Clock` (UTC), `teacherbox.*` platform properties, `shared.persistence.MigrationConnection`
  (module migrations run on one connection outside the pool, open until shutdown: H2 compiles `check (x in (…))`
  against the session that altered the table, and a pooled session is closed by the pool sooner or later).
  `ZonedJobs` (a `SchedulingConfigurer`, ADR-0056) schedules every SPI bean `shared.time.ZonedJob`
  (nightly housekeeping of `identity`, `notifications`, `billing`, events; board copies, series
  extension, backups) by its cron property in the instance time zone; both are read when the next
  run is computed, and on `SettingsChanged` naming `TEACHERBOX_TIMEZONE` or the job's cron variable
  the waiting run is cancelled and computed anew. `@Scheduled` stays only for fixed delays.
- `storage/` — `FileStorage` implementation (`/data/files/<module>/`).
- `portal/` — `shared.portal.Portal` implementation: name, address (the teacher's; default
  `https://<TEACHERBOX_DOMAIN>`), source colour, M3 scheme, named contrast, logo
  (`/api/public/portal`, `/api/public/portal/logo`, `/api/public/portal/manifest.webmanifest` — the web app manifest:
  the portal's name, its logo before the default icons `/icons/icon-{192,512,maskable-512}.png`, `theme_color` /
  `background_color` from `?theme=&background=` (`#rrggbb`, else the default `#efecf8`), `id` and `start_url` `/`), first-run setup flag (`/api/teacher/portal/setup`).
  `PortalTimeZone` keeps the teacher's time zone in `portal_settings.time_zone` (ADR-0056): the bean
  `shared.time.InstanceTimeZone` reads it on every call (empty or unknown — `Europe/Moscow`),
  `PUT /api/teacher/settings/time-zone` (`TEACHER` only; a region of the time zone database, else
  422 `portal.time-zone-invalid`) stores it and publishes `SettingsChanged(TEACHERBOX_TIMEZONE)`.
  Stored instants do not move; dates, reminders and jobs follow the new zone at once.
  Address changes by admin are audited.
- `backup/` — scheduled backups (`TEACHERBOX_BACKUP_CRON`; backups of every kind older than
  `TEACHERBOX_BACKUP_KEEP_DAYS`, 14 by default, are deleted after a new one; a new backup is refused
  with `backup.no-space` when the free space is below the last archive plus the files not yet in the
  store; format 2, ADR-0075: files once in `backups/blobs/<sha256>`, the archive holds
  `database.sql` and `checksums.sha256`, garbage collection of blobs no backup or waiting restore
  lists; each new backup is checked — hashes, then `RUNSCRIPT` into a throw-away H2 in
  `backups/.check/` — and `requireIntact` (restore) and `adopt` (Drive) check the hashes: a failure
  writes `<name>.broken` (`BackupInfo.broken`: not uploaded, not restorable, `backup.damaged`),
  deletes a blob with a wrong hash and publishes `BackupBroken`), download (the full form with
  `files/`), restore via restart (check archive → backup current → put into `restore/` → exit →
  apply before DB opens → module migrations; `TEACHERBOX_BACKUP_RESTART`; after a start
  `RestoreLeftovers` deletes `restore/previous-*` and `restore/applied/*` older than
  `TEACHERBOX_BACKUP_KEEP_DAYS`, `restore/failed/` stays), **full reset** (`/api/teacher/reset`)
  calling every module's `DataReset`; restore and reset are confirmed by password
  (`PasswordConfirmation`). `ResetIntegrationTest` checks that all tables are covered. What a module
  leaves out of the backup — SPI `shared.backup.BackupExclusions` (ADR-0037): rows of its tables
  (dropped from the H2 `SCRIPT` with their `SYSTEM_LOB_STREAM` parts, `BackupDump`) and files of its
  namespace (found before the dump).
- `backup/drive/` — copies in the teacher's Google Drive (ADR-0037): `DriveApi` (Drive v3, scope
  `drive.file`; the OAuth flow and error mapping are `shared.http.GoogleOAuth`, shared with `schedule`; uploads and downloads streamed through `OutboundHttp.streamingRequestFactory`), the connection in
  `<data-dir>/google-drive.json` (`DriveConnectionStore`; survives restore and reset), `CloudBackupService`: after
  `BackupCreated` of a scheduled or manual backup it uploads it in the background (one task at a time) into the
  portal's folder and keeps there the `TEACHERBOX_BACKUP_GOOGLE_KEEP` newest uploads (3 by default,
  live; 395.2), none older than `TEACHERBOX_BACKUP_KEEP_DAYS`; a rejected token disconnects with an
  error. Format 2 in the Drive (ADR-0075 §2, §4; 475.4): `<name>.zip.enc` and the subfolder `blobs`
  with `<sha256>.<key id>`, all encrypted by `BackupCipher` (AES-256-GCM in 64 KiB segments, key
  `TEACHERBOX_BACKUP_KEY`, deployment only; a bad value stops the start). An upload sends only the
  blobs the Drive lacks, the archive last; after the rotation the blobs no kept copy lists are
  deleted (only when the server has every kept copy's archive). A copy taken back is decrypted and
  `adopt` fetches the blobs the store lacks, then checks the hashes. No key — `backup.no-key`, a
  copy of another key — `backup.wrong-key`; the download stays plain.
  The administrator also has `GET /api/admin/backups/google`, `GET …/files`, `POST …/uploads/{name}`
  and `POST …/files/{id}/download`: technical backup management only, with no archive download to the device,
  OAuth management, account address, client ID or detailed connection errors. The admin backups page reuses
  `DrivePanel` with a page-scoped `DriveStore`; restored cloud copies refresh the server list.
  OAuth client — entered by the teacher (ADR-0056); proxy
  `TEACHERBOX_BACKUP_GOOGLE_PROXY`. REST (teacher): `GET|DELETE /api/teacher/backups/google`, `PUT …/client`,
  `POST …/authorize` (`{origin}` → consent URL), `GET …/files`, `POST …/files/{id}/download` (202, the copy is
  adopted as a backup via `BackupService.adopt` after the archive check), `POST …/uploads/{name}` (202); redirect
  `/api/public/backups/google/callback` → `/teacher/settings?drive=connected|denied|expired|failed#backups`.
- `backup/` failures (395.1, ADR-0061): a failed scheduled backup (`ScheduledBackup`) and a failed
  upload of a new scheduled or manual backup (`CloudBackupService`; not one the teacher sends by
  hand), and a backup that failed its check (`BackupBroken`, kind `BACKUP_FAILED`, 475.3) notify the
  teacher through `BackupFailures`: `NoticeRequested` with a `BackupNoticeKind` (`BACKUP_FAILED`,
  `BACKUP_UPLOAD_FAILED`), texts of `BackupNoticeTexts`, link `/teacher/settings#backups`. The
  platform knows no users: the teacher comes from SPI `shared.notice.NoticeRecipients` (implemented
  by `identity`); a failure has no transaction, so the notice is published in a new one. Notifying
  never fails the job; no teacher yet, nothing is sent. `DriveIntegrationCheck` for the
  administrator (no account address).
- `settings/` — admin settings (`/api/admin/settings`): `SettingsCatalog` holds every setting;
  `.env.example`
  lists only the read-only ones (deployment, LiveKit, accounts, security, logs — a test compares
  them); values in `<data>/config/settings.properties` loaded first
  by `AdminSettingsLoader`; secrets write-only; Compose variables and accounts read-only; change
  confirmed by password. The teacher's settings (ADR-0056) are rows of their modules, not in the
  catalog (the import of their old variables was removed in 1.0.0, 473.1). Access `EDITABLE` is
  the administrator's; the rest read-only — `DOCKER`, `ACCOUNT` or `ENV` (363.8:
  the token secret, `BACKUP_RESTART`, `LOGGING_*`, the LiveKit address; a value saved in the file
  before keeps applying and may only be removed with `null`). A `live` setting applies at once:
  `AdminSettingsService` replaces the in-force values in the `teacherboxAdminSettings` property
  source, publishes `shared.settings.SettingsChanged(names)` and answers `applied`; only the other
  changes restart the portal. Live consumers read through `shared.settings.LiveProperties` (binds
  their `@ConfigurationProperties` record on every call): homework upload limits (a file is bounded
  by 25 MB, the request ceiling), session lifetimes and lock rules (per sign-in), the sign-in rate
  limit (`AuthRateLimitFilter` reads it per request), the web push contact, delivery attempts, link
  code lifetime, backup and board copies kept. Proxies (YouTube, Google Calendar, Google Drive) go
  through `OutboundHttp.liveRequestFactory`, which reads the proxy per request and rebuilds the
  request factory when it changes; the Telegram address and proxy start the saved bot anew
  (`MessengerChannelFactory.settings()`). The backup crons are `ZonedJob`s (`-` switches a job off,
  an empty value means the default); the view gives a `CRON` setting `schedule` — `DailySchedule`
  «вкл/выкл + время» (`0 M H * * *` or `-`, by `SettingsCatalog.DEFAULT_CRONS` when unset; `null`
  for any other cron). The default AI proxy is live too (364.1: `ai.LlmClients` builds a provider's
  clients anew when the proxy in force changes). Each
  setting has a `section` key (`ai`, `backups`…); the page groups the settings into its own cards
  by name (`admin/settings/settings-page.ts`, 363.8). Sections, titles,
  hints and value problems come in the language of the request (`Accept-Language`, `Wording` pairs
  `ru`/`en`, `SettingKind.problem(…, Language)`; 0.11.1, ADR-0036).
- `admin/` — logs search and temporary log levels, status (version, uptime, memory, disk, DB, health),
  incomplete Modulith events with resubmit (completed ones are deleted nightly after 7 days,
  `EventPublications.purgeCompleted`), integration checks (`IntegrationCheck` beans; names and answers in
  the language of the request, `Language.current()`), diagnostics archive.
  Admin actions → `teacherbox.audit` logger.
- Logs — JSON (ECS) in `/data/logs/teacher-box.log` with rotation; console plain text; no personal data.

## Data

`portal_settings` (one row). Platform migration V2 adds the appearance preferences with `fidelity` / `standard`
defaults, preserving existing branding. Scheme IDs: `fidelity`, `tonal-spot`, `vibrant`, `expressive`, `neutral`,
`monochrome`, `content`, `rainbow`, `fruit-salad`. Contrast IDs: `reduced`, `standard`, `increased`, `maximum`.
The teacher's portal update validates both; public portal settings expose them. Omitted preferences in legacy
update requests retain their saved values. Logo changes, administrator updates and setup completion also
preserve them. They are included in backups; full reset restores the defaults.
Backups and settings file live in the data directory, not in the DB.

### H2 file size

The database file `db/teacherbox.mv.db` is opened with the URL of `application.yaml` and no
compaction settings of its own (stage 393, measured by the off-by-default
`platform/core/H2FileSizeMeasurement`). H2 keeps a replaced chunk for its 45 s retention, then
reuses the space while open, and a close (graceful shutdown) compacts within H2's default
`MAX_COMPACT_TIME` of 200 ms. So the file follows the write rate, not the number of writes: a 1 MB
board scene saved once a second (the editor's `SAVE_DELAY_MS`) holds the open file at ~65 MB and
leaves 1 MB after a close; a burst of back-to-back saves grows it by ~1 MB per save until 45 s
pass, and a close inside that window keeps the size until the next close. `MAX_COMPACT_TIME=5000`
won nothing stable, `SHUTDOWN COMPACT` only 0.5 MB more at the price of rewriting all data on
every stop, and a nightly compaction would close the database; none is used. Opening takes
9–23 ms whatever the file size. With JVM assertions on (tests), a burst past ~4 GB of file trips
an `assert` of H2 2.4.240 (`RandomAccessStore.validateFileLength`); production runs without them.

## Frontend

`features/admin/` (logs, status, events, integrations, backups, settings, diagnostics — `/admin/**`),
`features/settings/` (teacher settings: portal cards, setup wizard, backups with the Google Drive panel `backups/drive-panel.ts` and `DriveStore`, reset), `core/portal`.
The setup wizard (`settings/setup/setup-page.ts`, route `/teacher/setup` outside the shell) is
built from the Settings field components (`settings/fields/`, `billing` `PriceField`, `identity`
`TeacherNameField` and `ProfilePhoto`, `core/portal` `PortalAddressField`); it saves through the
same endpoints as Settings and calls `POST /api/teacher/portal/setup` on «Готово»
([screens.md](../screens.md#first-run-setup-teacher)).
Portal settings have three separate filled cards: Identity (name and logo), Appearance (base-colour
swatches, popup custom colour picker with HEX input, nine-scheme gallery and named contrast choices), and
Preview. At a container width of at least 48 em, Identity and Appearance occupy the left column and Preview
spans both rows on the right; narrower containers stack all three. Colour-scheme help opens
`teacher/appearance`. Changes are previewed locally and applied to the
portal on explicit save. Theme generation lives in `core/theme/`; scheme, contrast and colour each trigger
reapplication. MCU contrast values are −1 / 0 / 0.5 / 1 for the four stored IDs; the UI shows names only.
