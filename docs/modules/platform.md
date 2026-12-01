# platform

Infrastructure: security, HTTP errors, migrations bootstrap, file storage, backups and restore, full
reset, portal settings, admin sections and diagnostics. Depends on: `shared`; knows no business
module (it collects SPI beans). Schema `platform`. ADRs: [0002](../adr/0002-embedded-database.md),
[0004](../adr/0004-delivery-variants.md), [0010](../adr/0010-administrator-and-diagnostics.md),
[0014](../adr/0014-portal-settings-reset-and-restore.md), [0016](../adr/0016-admin-settings.md),
[0037](../adr/0037-backups-in-google-drive.md),
[0056](../adr/0056-teacher-settings-in-the-portal.md), [0075](../adr/0075-backup-format-2.md),
[0076](../adr/0076-backup-checks-new-blobs.md).
Operations guide — [`docs/operations.md`](../operations.md) (Russian).

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Parts** (one bullet per package — find the one you touch), **Data**, **Frontend**.

## Parts

- `security/` — Spring Security 7 resource server (JWT HS256, `TEACHERBOX_SECURITY_JWT_SECRET`),
  role rules by prefix (root `AGENTS.md` §4.3), auth rate limit. `ADMIN` reaches only
  `/api/admin/**`, `/api/me`, `/api/me/password`, `/api/me/language`; `GUARDIAN` —
  `/api/guardian/**` and, of the cabinet, those three plus `/api/me/avatar`,
  `/api/me/notifications/**`, `/api/me/channels/**`, `/api/me/push/**`; the rest of `/api/**` —
  `TEACHER` and `STUDENT`. Enforced here, not in controllers. `EndpointRolesTest` compares the roles
  that pass the URL rules for every handler mapping (`WebInvocationPrivilegeEvaluator`) with
  `src/test/resources/security/endpoint-roles.txt`: a new endpoint fails until it is listed.
- `web/` — `ProblemDetailsAdvice` (domain errors → RFC 9457 with `requestId`), `X-Request-Id` in MDC
  and response, `/api/client-errors` (browser errors, rate-limited). The SPA is served by nginx
  ([ADR-0031](../adr/0031-split-variant-only.md)).
- `core/` — auto-configuration, `Clock` (UTC), `teacherbox.*` properties,
  `shared.persistence.MigrationConnection` (module migrations run on one connection outside the
  pool, open until shutdown: H2 compiles `check (x in (…))` against the session that altered the
  table, and the pool closes its sessions sooner or later). `ZonedJobs` (a `SchedulingConfigurer`)
  schedules every SPI bean `shared.time.ZonedJob` (nightly housekeeping of `identity`,
  `notifications`, `billing`, `ai`, events; board copies, series extension, backups) by its cron
  property in the instance time zone; both are read when the next run is computed, and on
  `SettingsChanged` naming `TEACHERBOX_TIMEZONE` or the job's cron the waiting run is recomputed.
  `@Scheduled` stays only for fixed delays.
- `storage/` — `FileStorage` implementation (`/data/files/<module>/`).
- `portal/` — `shared.portal.Portal`: name, address (the teacher's; default
  `https://<TEACHERBOX_DOMAIN>`; admin changes audited), source colour, M3 scheme, named contrast,
  logo; `/api/public/portal`, `/api/public/portal/logo`, `/api/public/portal/manifest.webmanifest`
  (name, the logo before the default icons `/icons/icon-{192,512,maskable-512}.png`, `theme_color` /
  `background_color` from `?theme=&background=` — `#rrggbb`, else `#efecf8` — `id` and `start_url`
  `/`); first-run setup flag (`/api/teacher/portal/setup`). `PortalTimeZone` keeps the teacher's
  zone in `portal_settings.time_zone`: `shared.time.InstanceTimeZone` reads it on every call (empty
  or unknown — `Europe/Moscow`); `PUT /api/teacher/settings/time-zone` (`TEACHER`; a tz-database
  region, else 422 `portal.time-zone-invalid`) stores it and publishes
  `SettingsChanged(TEACHERBOX_TIMEZONE)`. Stored instants do not move; dates, reminders and jobs
  follow the new zone at once.
- `backup/` — format 2 ([ADR-0075](../adr/0075-backup-format-2.md); for people —
  [`operations.md`](../operations.md)): scheduled (`TEACHERBOX_BACKUP_CRON`) and manual backups,
  files once in `backups/blobs/<sha256>`, the archive holds `database.sql` and `checksums.sha256`.
  `teacherbox update` makes a manual one first through `POST /actuator/backup` (`BackupEndpoint`;
  from the loopback address only, nginx never exposes `/actuator/`), answered with its name.
  Backups older than `TEACHERBOX_BACKUP_KEEP_DAYS` (14) go after a new one; blobs no backup or
  waiting restore lists are collected. A new backup is refused with `backup.no-space` when free
  space is below the last archive plus the files not yet in the store. Each new backup is checked —
  the hashes of the dump and of the files the last backup did not list (the others' blobs were
  checked when stored; [ADR-0076](../adr/0076-backup-checks-new-blobs.md)), then `RUNSCRIPT` into a
  throw-away H2 in `backups/.check/`; `requireIntact` (restore) and `adopt` (Drive) check every
  hash; a failure writes `<name>.broken` (`BackupInfo.broken`: not
  uploaded, not restorable, `backup.damaged`), deletes a blob with a wrong hash and publishes
  `BackupBroken`. Download — the full form with `files/`. Restore via restart (check archive →
  backup current → put into `restore/` → exit → apply before the DB opens → module migrations;
  `TEACHERBOX_BACKUP_RESTART`); after a start `RestoreLeftovers` deletes `restore/previous-*` and
  `restore/applied/*` older than the keep days, `restore/failed/` stays. **Full reset**
  (`/api/teacher/reset`) calls every module's `DataReset`; restore and reset are confirmed by
  password (`PasswordConfirmation`); `ResetIntegrationTest` checks all tables are covered. SPI
  `shared.backup.BackupExclusions`: rows a module leaves out (dropped from the H2 `SCRIPT` with
  their `SYSTEM_LOB_STREAM` parts, `BackupDump`) and files of its namespace.
- `backup/drive/` — copies in the teacher's Google Drive
  ([ADR-0037](../adr/0037-backups-in-google-drive.md)): `DriveApi` (Drive v3, scope `drive.file`;
  OAuth and error mapping — `shared.http.GoogleOAuth`; streaming via
  `OutboundHttp.streamingRequestFactory`), the connection in `<data-dir>/google-drive.json`
  (`DriveConnectionStore`; survives restore and reset). `CloudBackupService` uploads each new
  scheduled or manual backup in the background (one task at a time) and keeps the
  `TEACHERBOX_BACKUP_GOOGLE_KEEP` newest (3, live), none older than the keep days; a rejected token
  disconnects with an error. In the Drive: `<name>.zip.enc` and `blobs/<sha256>.<key id>`, encrypted
  by `BackupCipher` (AES-256-GCM, 64 KiB segments, `TEACHERBOX_BACKUP_KEY`, deployment only; a bad
  value stops the start); only missing blobs are sent, the archive last; after rotation unlisted
  blobs are deleted (only when the server has every kept copy's archive). A copy taken back is
  decrypted and `adopt` fetches missing blobs, then checks hashes. No key — `backup.no-key`, another
  key — `backup.wrong-key`. OAuth client entered by the teacher; proxy
  `TEACHERBOX_BACKUP_GOOGLE_PROXY`. REST (teacher): `GET|DELETE /api/teacher/backups/google`,
  `PUT …/client`, `POST …/authorize` (`{origin}` → consent URL), `GET …/files`,
  `POST …/files/{id}/download` (202, adopted via `BackupService.adopt`), `POST …/uploads/{name}`
  (202); callback `/api/public/backups/google/callback` →
  `/teacher/settings?drive=connected|denied|expired|failed#backups`. The administrator has
  `GET /api/admin/backups/google`, `GET …/files`, `POST …/uploads/{name}`,
  `POST …/files/{id}/download` — technical only: no download to the device, OAuth, account address,
  client ID or detailed errors.
- **Backup failures** ([ADR-0061](../adr/0061-modules-write-their-notifications.md)): a failed
  scheduled backup (`ScheduledBackup`), a failed upload of a new backup (not one sent by hand) and a
  backup that failed its check (`BackupBroken`) notify the teacher through `BackupFailures`:
  `NoticeRequested` with `BackupNoticeKind` (`BACKUP_FAILED`, `BACKUP_UPLOAD_FAILED`),
  `BackupNoticeTexts`, link `/teacher/settings#backups`. The teacher comes from SPI
  `shared.notice.NoticeRecipients` (implemented by `identity`); published in a new transaction;
  notifying never fails the job; no teacher — nothing sent. `DriveIntegrationCheck` for the
  administrator (no account address).
- `settings/` — admin settings (`/api/admin/settings`): `SettingsCatalog` holds every setting;
  `.env.example` lists only the read-only ones (a test compares them); values in
  `<data>/config/settings.properties`, loaded first by `AdminSettingsLoader`; secrets write-only;
  changes confirmed by password. The teacher's settings are rows of their modules, not in the
  catalog. Access `EDITABLE` is the administrator's; the rest read-only — `DOCKER`, `ACCOUNT` or
  `ENV` (token secret, `BACKUP_RESTART`, `LOGGING_*`, LiveKit address; a value saved in the file
  keeps applying and may only be removed with `null`). A `live` setting applies at once:
  `AdminSettingsService` replaces it in the `teacherboxAdminSettings` property source, publishes
  `shared.settings.SettingsChanged(names)` and answers `applied`; other changes restart the portal.
  Live consumers read through `shared.settings.LiveProperties` (binds the `@ConfigurationProperties`
  record per call): homework upload limits (a file ≤ 25 MB, the request ceiling), session lifetimes
  and lock rules (per sign-in), the sign-in rate limit (per request), web push contact, delivery
  attempts, link code lifetime, backups and board copies kept, the AI proxy. Proxies (YouTube,
  Google Calendar, Google Drive) go through `OutboundHttp.liveRequestFactory` (rebuilt when the
  proxy changes); the Telegram address and proxy restart the saved bot
  (`MessengerChannelFactory.settings()`). Backup crons are `ZonedJob`s (`-` switches off, empty —
  default); a `CRON` setting's view gives `schedule` — `DailySchedule` «вкл/выкл + время» (`0 M H *
  * *` or `-`, by `SettingsCatalog.DEFAULT_CRONS` when unset; `null` for any other cron). Each
  setting has a `section` (`ai`, `backups`…); `admin/settings/settings-page.ts` groups them into
  cards. Sections, titles, hints and problems come in the request's language (`Accept-Language`,
  `Wording` pairs, `SettingKind.problem(…, Language)`).
- `admin/` — log search and temporary log levels, status (version, uptime, memory, disk, DB,
  health), incomplete Modulith events with resubmit (completed ones deleted nightly after 7 days,
  `EventPublications.purgeCompleted`), integration checks (`IntegrationCheck` beans; in the
  request's language, `Language.current()`), diagnostics archive. Admin actions → `teacherbox.audit`
  logger.
- Logs — JSON (ECS) in `/data/logs/teacher-box.log` with rotation; console plain text; no personal
  data.

## Data

`portal_settings` (one row): branding, address, time zone, scheme (`fidelity`, `tonal-spot`,
`vibrant`, `expressive`, `neutral`, `monochrome`, `content`, `rainbow`, `fruit-salad`; default
`fidelity`) and contrast (`reduced`, `standard`, `increased`, `maximum`; default `standard`). The
teacher's update validates both; requests without them, logo changes, administrator updates and
setup completion keep the saved values. In backups; the full reset restores the defaults. Backups
and the settings file live in the data directory, not in the DB.

**H2 file size:** `db/teacherbox.mv.db` is opened with the URL of `application.yaml` and no
compaction settings of its own (measured by the off-by-default
`platform/core/H2FileSizeMeasurement`). H2 keeps a replaced chunk for 45 s, then reuses the space,
and a graceful close compacts within the default `MAX_COMPACT_TIME` (200 ms) — so the file follows
the write rate: a 1 MB board scene saved once a second holds it at ~65 MB and leaves 1 MB after a
close. A larger `MAX_COMPACT_TIME`, `SHUTDOWN COMPACT` or a nightly compaction won nothing worth
their cost; none is used. With JVM assertions on (tests), a burst past ~4 GB trips an `assert` of H2
2.4.240 (`RandomAccessStore.validateFileLength`); production runs without them.

## Frontend

`features/admin/` (logs, status, events, integrations, backups, settings, diagnostics — `/admin/**`;
the backups page reuses `DrivePanel` with a page-scoped `DriveStore`), `features/settings/` (portal
cards, setup wizard, backups with `backups/drive-panel.ts` and `DriveStore`, reset), `core/portal`.

- **Setup wizard** (`settings/setup/setup-page.ts`, `/teacher/setup` outside the shell) — built from
  the Settings field components (`settings/fields/`, `billing` `PriceField`, `identity`
  `TeacherNameField` and `ProfilePhoto`, `core/portal` `PortalAddressField`); saves through the same
  endpoints and calls `POST /api/teacher/portal/setup` on «Готово»
  ([screens.md](../screens.md#first-run-setup-teacher)).
- **Portal settings:** three filled cards — Identity (name, logo), Appearance (base-colour swatches,
  custom colour picker with HEX, nine-scheme gallery, named contrast) and Preview; from a container
  width of 48 em Identity and Appearance are the left column and Preview spans both rows on the
  right. Colour-scheme help opens `teacher/appearance`. Changes preview locally and apply on save.
  Theme generation — `core/theme/`; MCU contrast values are −1 / 0 / 0.5 / 1 for the four IDs; the
  UI shows names only.
