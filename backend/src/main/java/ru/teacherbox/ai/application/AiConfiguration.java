package ru.teacherbox.ai.application;

import java.time.Clock;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationInitializer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import ru.teacherbox.shared.persistence.MigrationConnection;
import ru.teacherbox.shared.persistence.ModuleMigrations;
import ru.teacherbox.shared.time.ZonedJob;

@Configuration(proxyBeanMethods = false)
class AiConfiguration {

    @Bean
    FlywayMigrationInitializer aiMigrations(MigrationConnection connection) {
        return ModuleMigrations.initializer(connection, "ai");
    }

    /** Folds the request log of old months into monthly totals every night ({@link AiUsage#foldOldMonths}). */
    @Bean
    ZonedJob aiHousekeeping(AiUsage usage, Clock clock) {
        return ZonedJob.of("ai-housekeeping", "teacherbox.ai.housekeeping-cron", "0 40 4 * * *",
                () -> usage.foldOldMonths(clock.instant()));
    }
}
