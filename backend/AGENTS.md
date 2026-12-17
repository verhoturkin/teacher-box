# backend/AGENTS.md — Spring Boot backend

Loaded when working under `backend/`. The root [`AGENTS.md`](../AGENTS.md) (isolation §4.2, roles
§4.3, commits §8) still applies. Dependency matrix and shared SPIs —
[`docs/architecture.md`](../docs/architecture.md); module facts —
[`docs/modules/`](../docs/modules).

## Module structure

Each business module is a direct subpackage of `ru.teacherbox`
([ADR-0001](../docs/adr/0001-modular-monolith.md)):

```
<module>/
├── package-info.java   # @ApplicationModule(allowedDependencies = {...}) + @NullMarked
├── api/                # PUBLIC contract (@NamedInterface("api")): facades (interfaces), DTOs and domain events (records)
├── domain/             # aggregates, value objects, rules. Plain Java, no Spring (ArchUnit)
├── application/        # use-case services (@Service, @Transactional) implementing api facades
├── persistence/        # JdbcClient repositories: explicit SQL to own schema only
├── web/                # REST controllers and their request/response DTOs
└── <adapter>/          # external integrations (telegram/, vk/, llm/, google/, chat/ ...)
```

- Sync calls to another module — its `api` facade, reads/checks only. Async — domain events
  (`record` in `api`) published via `ApplicationEventPublisher`, handled by
  `@ApplicationModuleListener`, stored in the Event Publication Registry (resent after restart).
  Producers know nothing about consumers.
- Listeners are idempotent: a redelivered event must not double-apply.
- Files — only via `shared.files.FileStorage`, in the module's namespace `/data/files/<module>/`.

## Shared kernel and SPIs (`shared`, OPEN module)

Full SPI table (`Ids`, `Money`, `CurrentUser`, `PasswordConfirmation`, `Portal.link`,
`OutboundHttp` / `GoogleOAuth`, `LiveProperties`, `DataReset`, `AuditLog`, `IntegrationCheck`,
`ChatAction`, `NoticeRequested`, server i18n dictionaries, `shared.error`) and `platform`
auto-configuration notes — [`docs/architecture.md`](../docs/architecture.md). Key invariants:

- **Every new table** goes into the module's `shared.reset.DataReset` (`tables()` and `erase()`),
  or `ResetIntegrationTest` fails.
- Read live admin settings per call via `shared.settings.LiveProperties` (never keep in a field);
  publish user notifications as `shared.notice.NoticeRequested` with per-language texts from the
  module's `enum` dictionary.
- Business modules never depend on `platform`; they get infra only via Spring/`shared` types.

## Conventions

- Java 25: `record` for DTOs/events/value objects, `sealed` for closed hierarchies, pattern matching
  in `switch`. No Lombok. Constructor injection only, `private final` fields, no field `@Autowired`.
- `@NullMarked` (JSpecify) in every package's `package-info.java`; nullable — explicit `@Nullable`.
- Time — `Instant` (UTC) from the injected `Clock`; teacher time zone —
  `shared.time.InstanceTimeZone` (read `zoneId()` per call, never keep it in a field); a cron job
  in that zone — SPI `shared.time.ZonedJob`, not `@Scheduled(zone = …)`.
- DB — `JdbcClient` with explicit SQL; table names schema-prefixed (`billing.payments`), unquoted;
  mutable tables have `version` (optimistic locking `UPDATE ... WHERE id = ? AND version = ?`). No
  SQL, FKs or JOINs to other schemas; only UUIDs cross module boundaries.
- Repositories: the check after a versioned `UPDATE`/`DELETE` is
  `shared.persistence.OptimisticLock.requireUpdated(affected, "Lesson", id)`. A flat record whose
  components are the selected columns in camelCase (enums by name, nullable `Integer`/`Long`
  included) is read with `.query(RecordRowMapper.of(Record.class))`, never
  `.query(Record.class)` (H2 logs a failed lookup per column; `RowMapperTests`); a hand-written
  mapper stays where a value is converted (`Money`, JSON, a `restore` factory, a renamed column).
  A nullable number is read with `rs.getObject("col", Integer.class)`, not `rs.wasNull()`. No
  shared column readers and no Spring Data JDBC (they save no lines).
- Migrations — bean `ModuleMigrations.initializer(migrationConnection, "<module>")` in the module
  config (a `MigrationConnection` outside the pool — H2 check constraints keep the session that
  altered the table), scripts in `src/main/resources/db/migration/<module>/V<n>__<description>.sql`,
  own history table. A released script is never edited — every change is the next `V<n>`.
  `UpgradeIntegrationTest` loads the previous release's database — `upgrade/previous-release.sql`,
  an H2 `SCRIPT` dump with every module's Flyway history and a few seeded rows — starts the
  application on it (this release's migrations run, Flyway validates the checksums of the released
  ones) and reads a row of each module through its own code. Each release refreshes the dump
  (skill `release`, step 4), so the next one is tested against it.
- Config — typed `@ConfigurationProperties` records, prefix `teacherbox.<module>`; a new setting —
  skill `new-setting`. A teacher's setting is a row of its module, not a variable.
- Input validation — Jakarta Validation in `web`. REST prefixes and role checks — root §4.3; every
  endpoint returning student data has a test "another student gets 403/404" and a guardian decision
  (root §4.3): the parent reads it under `/api/guardian/students/{studentId}/**` or not at all; a
  new endpoint is listed in `src/test/resources/security/endpoint-roles.txt` (`EndpointRolesTest`).
- Logs — IDs, never names or texts.
- Server copy — Russian and British English together, each written on its own
  (`docs/glossary.md`, `docs/writing.md`); review whole messages with placeholders and plural forms.
- Spring Boot 4: modular starters (`spring-boot-starter-webmvc`, `-flyway`, `-webmvc-test`); Jackson
  3 is package `tools.jackson`. Check current docs (context7) for unfamiliar APIs.
- `ai` module: Claude/LLM integration code — load the `claude-api` skill first.

## Tests

Stack: JUnit 6, AssertJ, Mockito, Spring Modulith Test, ArchUnit, JaCoCo. Gate (`./mvnw clean
verify`): lines ≥ 90 %, branches ≥ 80 %.

- **Unit** — domain and application (Mockito for ports).
- **Module** — `@<Module>IntegrationTest` (`@ApplicationModuleTest` + MockMvc +
  `testing.MutableClock`): only the module and its allowed dependencies start; other modules —
  `@MockitoBean` of their `api` facades; events via `Scenario`.
- **Web** — MockMvc/`MockMvcTester`: status codes, validation, role auth, own-data access.
- **Persistence** — in-memory H2 with the module's real Flyway migrations (`@JdbcTest` + `@Import`
  of the module config, or `@ApplicationModuleTest`).
- **Architecture** — `ModularityTests` (Modulith verify + docs), ArchUnit, `SchemaIsolationTests`
  (no SQL to other schemas).
- **Adapters** — `MockRestServiceServer`, or a local HTTP server for non-`RestClient` clients
  (Anthropic SDK); no real network.

```bash
../scripts/verify.sh backend                     # full verification (preferred; minimal stdout)
./mvnw -q test -Dtest='Ledger*,ModularityTests'  # classes while iterating (no coverage gate)
./mvnw spring-boot:run                           # run, data in ./data
```

Test logs are quiet (root `WARN` in `src/test/resources/config/application.yaml`); a test's stdout
goes to `target/surefire-reports/<Class>-output.txt`, stack traces are trimmed to the test.
