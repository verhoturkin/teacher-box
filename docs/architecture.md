# Architecture reference

Static reference tables moved out of `AGENTS.md` and `backend/AGENTS.md` so every session loads
less; the rules are unchanged. Read the section you need: `grep -n '^##' docs/architecture.md`.

## Module dependency matrix

Declared in each module's `package-info.java` and enforced by `ModularityTests`
(`ApplicationModules.verify()`, ArchUnit).

| Module | May depend on |
|---|---|
| `shared` | — |
| `platform`, `identity` | `shared` |
| `meetings`, `boards`, `textbooks` | `shared`, `identity::api` |
| `billing` | `shared`, `identity::api`, `schedule::api` (events only: lesson outcome → charge) |
| `homework` | `shared`, `identity::api`, `textbooks::api` (summaries and pages of bound textbooks) |
| `notifications` | `shared`, `identity::api` (recipients and their languages; ADR-0061) |
| `ai` | `shared`, `textbooks::api`, `homework::api` (sources of drafts, ADR-0039), `schedule::api` (the lesson journal, ADR-0072) |
| `schedule` | `shared`, `identity::api`, `meetings::api` (room links), `textbooks::api` (lesson plans), `homework::api` (lesson homework; ADR-0071) |

Business modules never depend on `platform`; `platform` knows no business module (it collects SPI
beans).

## Shared kernel and SPIs (`shared`, OPEN module)

| Need | Use |
|---|---|
| IDs | `UUID` v7 via `shared.Ids` |
| Money | `shared.money.Money` — `long` minor units + instance currency; never `double` |
| Current user / role | `shared.security.CurrentUser` |
| Password confirmation for dangerous actions | `shared.security.PasswordConfirmation` (implemented by `identity`) |
| Absolute links (messages, invites, calendars, OAuth redirects) | `shared.portal.Portal.link(...)` — never the request address ([ADR-0014](adr/0014-portal-settings-reset-and-restore.md)) |
| Outbound HTTP | `RestClient` from `shared.http.OutboundHttp` (HTTP/1.1, buffered body, proxy); Google OAuth (code, refresh, revoke, error mapping) — `shared.http.GoogleOAuth`, the API calls stay in the module; per-integration proxy `TEACHERBOX_<MODULE>_..._PROXY` parsed by `OutboundProxy.setting`; Russian services go direct ([ADR-0009](adr/0009-external-integrations.md)) |
| A setting the administrator changes without a restart | read it on every call through `shared.settings.LiveProperties` (never keep it in a field) and mark it `live` in `SettingsCatalog`; what is built from it (a client, a schedule) rebuilds on `shared.settings.SettingsChanged` |
| Full reset | SPI `shared.reset.DataReset` — **every new table goes into the module's `tables()` and `erase()`**, or `ResetIntegrationTest` fails |
| Admin / bot audit | `shared.diagnostics.AuditLog` (no personal data) |
| External service health | SPI `shared.diagnostics.IntegrationCheck` (collected by `platform`) |
| Messenger bot action | SPI `shared.chat.ChatAction` + helpers in `shared.chat` ([ADR-0013](adr/0013-bot-dialogs.md)); checks rights like REST, changes only its own module; texts in `ChatUser.language()` |
| Notify a user (inbox, messengers, web push) | publish `shared.notice.NoticeRequested` in the transaction of the change ([ADR-0061](adr/0061-modules-write-their-notifications.md)): the texts in every language from the module's dictionary, a kind from the module's `NoticeKind` enum (known to `notifications`: `NotificationKind`), the portal link; `notifications` picks the recipient's language and delivers; `platform`, which knows no users, takes the teacher from `shared.notice.NoticeRecipients` |
| Texts the server writes (notifications, bot, calendars, admin answers) | a dictionary `enum` per module with a constant per `shared.i18n.Language` and `of(Language)` ([ADR-0036](adr/0036-server-texts-in-the-users-language.md)); for a recipient — `UserDirectory.language(id)`, in an answer — `Language.current()`; `ServerDictionariesTests` calls every text |
| Domain errors | exceptions from `shared.error` → `ProblemDetail` (RFC 9457) in `platform` |

`platform` infra is auto-configuration (`META-INF/spring/...AutoConfiguration.imports`); `shared`
and `platform` are shared modules (`@Modulithic(sharedModules = ...)`) and start in every
`@ApplicationModuleTest`. Business modules never depend on `platform`; they get infra only via
Spring/`shared` types (`JwtEncoder`, `PasswordEncoder`, `Clock`, `FileStorage`, `CurrentUser`).
