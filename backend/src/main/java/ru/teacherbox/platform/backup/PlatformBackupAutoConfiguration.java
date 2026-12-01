package ru.teacherbox.platform.backup;

import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.info.BuildProperties;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;
import ru.teacherbox.platform.core.PlatformCoreAutoConfiguration;
import ru.teacherbox.platform.core.PlatformProperties;
import ru.teacherbox.platform.backup.drive.CloudBackupService;
import ru.teacherbox.platform.backup.drive.DriveApi;
import ru.teacherbox.platform.backup.drive.DriveConnectionStore;
import ru.teacherbox.platform.backup.drive.DriveIntegrationCheck;
import ru.teacherbox.shared.backup.BackupExclusions;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.http.OutboundHttp;
import ru.teacherbox.shared.notice.NoticeRecipients;
import ru.teacherbox.shared.settings.LiveProperties;
import ru.teacherbox.shared.portal.Portal;
import ru.teacherbox.shared.reset.DataReset;
import ru.teacherbox.shared.security.PasswordConfirmation;
import ru.teacherbox.shared.time.InstanceTimeZone;
import ru.teacherbox.shared.time.ZonedJob;

/** Backups in {@code <data-dir>/backups} on a schedule and on demand, their copies in Google Drive. */
@AutoConfiguration(after = PlatformCoreAutoConfiguration.class,
        afterName = "org.springframework.boot.jdbc.autoconfigure.JdbcClientAutoConfiguration")
@EnableConfigurationProperties(BackupProperties.class)
public class PlatformBackupAutoConfiguration {

    private static final String DRIVE_PROXY = "TEACHERBOX_BACKUP_GOOGLE_PROXY";
    private static final Duration DRIVE_CONNECT_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration DRIVE_READ_TIMEOUT = Duration.ofSeconds(30);
    /** Until Google answers an upload or starts a download: the whole file goes first. */
    private static final Duration DRIVE_TRANSFER_TIMEOUT = Duration.ofHours(2);

    @Bean
    BackupService backupService(JdbcClient jdbc, PlatformProperties platform, Environment environment,
            InstanceTimeZone timeZone, ObjectProvider<BuildProperties> build, Clock clock,
            ObjectProvider<BackupExclusions> exclusions, ApplicationEventPublisher events) {
        BuildProperties info = build.getIfAvailable();
        return new BackupService(jdbc, platform.dataDir(), new LiveProperties<>(environment, BackupProperties.class),
                timeZone,
                info == null ? null : info.getVersion(), clock, () -> exclusions.orderedStream().toList(), events);
    }

    @Bean
    BackupEndpoint backupEndpoint(BackupService backups) {
        return new BackupEndpoint(backups);
    }

    @Bean
    RestoreLeftovers restoreLeftovers(PlatformProperties platform, Environment environment, Clock clock) {
        return new RestoreLeftovers(platform.dataDir(), new LiveProperties<>(environment, BackupProperties.class),
                clock);
    }

    @Bean
    @ConditionalOnMissingBean
    Restarter restarter(ConfigurableApplicationContext context) {
        return new Restarter(() -> SpringApplication.exit(context, () -> Restarter.EXIT_CODE), System::exit,
                Duration.ofSeconds(1));
    }

    @Bean
    RestoreService restoreService(BackupService backups, PlatformProperties platform,
            ObjectProvider<PasswordConfirmation> passwords, Restarter restarter, BackupProperties properties,
            Clock clock) {
        return new RestoreService(backups, platform.dataDir(), passwords, restarter, properties.restart(),
                clock.instant());
    }

    @Bean
    ResetService resetService(BackupService backups, RestoreService restores, ObjectProvider<DataReset> resets,
            ObjectProvider<PlatformTransactionManager> transactions, JdbcClient jdbc, PlatformProperties platform) {
        return new ResetService(backups, restores, resets, transactions, jdbc, platform.dataDir());
    }

    /** The proxy is read on every request: the administrator changes it without a restart (ADR-0056). */
    @Bean
    DriveApi driveApi(RestClient.Builder builder, BackupProperties properties, Environment environment) {
        BackupProperties.Google google = properties.google();
        LiveProperties<BackupProperties> live = new LiveProperties<>(environment, BackupProperties.class);
        Supplier<@Nullable String> proxy = () -> live.get().google().proxy();
        RestClient.Builder http = builder.clone().requestFactory(OutboundHttp.liveRequestFactory(DRIVE_PROXY, proxy,
                DRIVE_CONNECT_TIMEOUT, DRIVE_READ_TIMEOUT));
        RestClient files = builder.clone().requestFactory(OutboundHttp.liveStreamingRequestFactory(DRIVE_PROXY, proxy,
                DRIVE_CONNECT_TIMEOUT, DRIVE_TRANSFER_TIMEOUT)).build();
        return new DriveApi(http.clone().baseUrl(google.oauthUrl()).build(), http.clone().baseUrl(google.apiUrl()).build(),
                files, google.authorizationUrl(), google.apiUrl(), google.uploadUrl());
    }

    @Bean
    DriveConnectionStore driveConnectionStore(PlatformProperties platform, JsonMapper json) {
        return new DriveConnectionStore(platform.dataDir().resolve("google-drive.json"), json);
    }

    /** The teacher comes from the identity module, through {@code shared} (ADR-0061). */
    @Bean
    BackupFailures backupFailures(ObjectProvider<NoticeRecipients> recipients, ApplicationEventPublisher events,
            ObjectProvider<PlatformTransactionManager> transactions) {
        PlatformTransactionManager manager = transactions.getIfAvailable();
        return new BackupFailures(recipients::getIfAvailable, events,
                manager == null ? TransactionOperations.withoutTransaction() : new TransactionTemplate(manager));
    }

    @Bean
    CloudBackupService cloudBackupService(DriveApi api, DriveConnectionStore store, BackupService backups,
            Environment environment, Portal portal, Clock clock, BackupFailures failures, BackupProperties properties) {
        return new CloudBackupService(api, store, backups, new LiveProperties<>(environment, BackupProperties.class),
                portal, clock, failures, Executors.newSingleThreadExecutor(Thread.ofVirtual().name("google-drive").factory()),
                properties.key());
    }

    @Bean
    DriveIntegrationCheck driveIntegrationCheck(CloudBackupService drive) {
        return new DriveIntegrationCheck(drive);
    }

    @Bean
    ScheduledBackup scheduledBackup(BackupService backups, BackupFailures failures) {
        return new ScheduledBackup(backups, failures);
    }

    /**
     * Runs only when scheduling is enabled ({@code teacherbox.scheduling.enabled}); a failure notifies the
     * teacher.
     */
    static class ScheduledBackup implements ZonedJob {

        private static final Logger log = LoggerFactory.getLogger(ScheduledBackup.class);

        private final BackupService backups;
        private final BackupFailures failures;

        ScheduledBackup(BackupService backups, BackupFailures failures) {
            this.backups = backups;
            this.failures = failures;
        }

        @Override
        public String name() {
            return "backup";
        }

        @Override
        public String cronProperty() {
            return "teacherbox.backup.cron";
        }

        @Override
        public String defaultCron() {
            return "0 30 3 * * *";
        }

        @Override
        public void run() {
            try {
                backups.create(BackupKind.SCHEDULED);
            } catch (BusinessRuleException e) {
                if (!"backup.damaged".equals(e.code())) {
                    log.error("Scheduled backup failed", e);
                    failures.backupFailed();
                }
                // backup.damaged: the copy is marked and the teacher notified (BackupBroken)
            } catch (RuntimeException e) {
                log.error("Scheduled backup failed", e);
                failures.backupFailed();
            }
        }
    }
}
