package ru.teacherbox.ai;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import ru.teacherbox.ai.application.AiUsage;
import ru.teacherbox.ai.application.AiViews.UsageReport;
import ru.teacherbox.ai.domain.AiFeature;
import ru.teacherbox.ai.domain.AiRequest;
import ru.teacherbox.ai.domain.RequestStatus;
import ru.teacherbox.ai.persistence.AiRequestRepository;

/** Requests of whole months older than 12 months are folded into monthly totals (ADR-0074). */
@AiIntegrationTest
class UsageRetentionIntegrationTests {

    /** Months far before the other tests' requests, in the test time zone (Moscow, +03:00). */
    private static final Instant NOW = Instant.parse("2018-06-15T12:00:00Z");

    @Autowired
    AiRequestRepository requests;

    @Autowired
    AiUsage usage;

    @Test
    void oldMonthsAreFoldedOnceAndTheUsageStaysTheSame() {
        UUID model = UUID.randomUUID();
        log(AiFeature.HOMEWORK_DRAFT, model, 100, 10, "2017-03-01T00:30:00+03:00");
        log(AiFeature.HOMEWORK_DRAFT, model, 200, 20, "2017-03-31T23:59:00+03:00");
        log(AiFeature.REVIEW_DRAFT, model, 300, 30, "2017-03-15T12:00:00+03:00");
        log(AiFeature.REVIEW_DRAFT, null, 400, 40, "2017-03-16T12:00:00+03:00");
        log(AiFeature.HOMEWORK_DRAFT, null, 500, 50, "2017-05-31T23:00:00+03:00");
        log(AiFeature.HOMEWORK_DRAFT, model, 600, 60, "2017-06-01T00:00:00+03:00");
        UsageReport march = usage.report(YearMonth.of(2017, 3));
        UsageReport may = usage.report(YearMonth.of(2017, 5));
        UsageReport june = usage.report(YearMonth.of(2017, 6));

        assertThat(usage.foldOldMonths(NOW)).as("removed rows of March and May").isEqualTo(5);
        assertThat(usage.foldOldMonths(NOW)).as("a rerun").isZero();

        assertThat(usage.report(YearMonth.of(2017, 3))).usingRecursiveComparison()
                .ignoringFields("recent", "moreRecent", "monthlyTokenLimit").isEqualTo(march);
        assertThat(usage.report(YearMonth.of(2017, 5))).usingRecursiveComparison()
                .ignoringFields("recent", "moreRecent", "monthlyTokenLimit").isEqualTo(may);
        assertThat(usage.report(YearMonth.of(2017, 3)).recent()).as("no rows left").isEmpty();
        assertThat(march.usedTokens()).isEqualTo(1100);
        assertThat(usage.report(YearMonth.of(2017, 6))).as("within 12 months").usingRecursiveComparison()
                .ignoringFields("monthlyTokenLimit").isEqualTo(june);
        assertThat(june.recent()).hasSize(1);
    }

    private void log(AiFeature feature, @Nullable UUID modelId, long input, long output, String at) {
        requests.insert(new AiRequest(UUID.randomUUID(), feature, "fake", "old-model", modelId,
                RequestStatus.SUCCEEDED, input, output, 1, null, OffsetDateTime.parse(at).toInstant()));
    }
}
