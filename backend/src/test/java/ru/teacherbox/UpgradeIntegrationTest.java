package ru.teacherbox;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import ru.teacherbox.ai.application.AiUsage;
import ru.teacherbox.billing.application.BillingQueryService;
import ru.teacherbox.boards.persistence.BoardRepository;
import ru.teacherbox.homework.api.Assignments;
import ru.teacherbox.homework.persistence.AttachmentRepository;
import ru.teacherbox.identity.api.UserDirectory;
import ru.teacherbox.notifications.persistence.InboxRepository;
import ru.teacherbox.schedule.api.LessonJournal;

/**
 * Upgrade test (478.2): the database of the previous release, {@code upgrade/previous-release.sql} (an H2
 * {@code SCRIPT} with every module's Flyway history), gets this release's migrations when the application starts,
 * and its rows stay readable. Flyway validates on migrate, so an edited released script fails here.
 *
 * <p>At each release, after its last migration: {@code ./mvnw -q test -Dtest=UpgradeIntegrationTest
 * -Dteacherbox.upgrade.refresh=true} rewrites the fixture with the migrated database, and the release commits it.
 */
@SpringBootTest
class UpgradeIntegrationTest {

    private static final String URL = "jdbc:h2:mem:upgrade-" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1";
    private static final String FIXTURE = "src/test/resources/upgrade/previous-release.sql";

    private static final UUID TEACHER = id(1);
    private static final UUID STUDENT = id(2);
    private static final UUID LESSON = id(3);
    private static final UUID ASSIGNMENT = id(7);
    private static final UUID ATTACHMENT = id(8);
    private static final UUID BOARD = id(9);
    private static final UUID NOTICE = id(10);

    @Autowired
    UserDirectory users;

    @Autowired
    LessonJournal journal;

    @Autowired
    BillingQueryService billing;

    @Autowired
    Assignments assignments;

    @Autowired
    AttachmentRepository attachments;

    @Autowired
    BoardRepository boards;

    @Autowired
    InboxRepository inbox;

    @Autowired
    AiUsage ai;

    @Autowired
    JdbcClient jdbc;

    @DynamicPropertySource
    static void previousRelease(DynamicPropertyRegistry registry) throws SQLException {
        // The connection stays open with the database (DB_CLOSE_DELAY=-1); the context migrates it on start.
        try (Connection connection = DriverManager.getConnection(URL, "sa", "");
                Statement statement = connection.createStatement()) {
            statement.execute("runscript from 'classpath:upgrade/previous-release.sql'");
        }
        registry.add("spring.datasource.url", () -> URL);
    }

    @Test
    void previousReleaseDataStaysReadable() {
        assertThat(users.teacherId()).isEqualTo(TEACHER);
        assertThat(users.findStudent(STUDENT)).hasValueSatisfying(
                student -> assertThat(student.displayName()).isEqualTo("Upgrade Student"));
        assertThat(journal.ofStudent(STUDENT, LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30)))
                .singleElement()
                .satisfies(lesson -> assertThat(lesson.lessonId()).isEqualTo(LESSON));

        var ledger = billing.ledger(STUDENT);
        assertThat(ledger.payments()).singleElement()
                .satisfies(payment -> assertThat(payment.amount()).isEqualTo(300_000));
        assertThat(ledger.balance()).isEqualTo(150_000);

        assertThat(assignments.find(List.of(ASSIGNMENT))).singleElement()
                .satisfies(assignment -> assertThat(assignment.title()).isEqualTo("Upgrade homework"));
        assertThat(attachments.findById(ATTACHMENT)).hasValueSatisfying(
                file -> assertThat(file.fileKey()).isEqualTo("upgrade-file-key"));
        assertThat(boards.findById(BOARD)).hasValueSatisfying(
                board -> assertThat(board.title()).isEqualTo("Upgrade board"));
        assertThat(inbox.findById(NOTICE)).hasValueSatisfying(
                notice -> assertThat(notice.title()).isEqualTo("Upgrade notice"));
        assertThat(ai.report(YearMonth.of(2026, 11)).usedTokens()).isEqualTo(1_500);

        if (Boolean.getBoolean("teacherbox.upgrade.refresh")) {
            jdbc.sql("script nopasswords nosettings to '" + FIXTURE + "'").query().listOfRows();
        }
    }

    private static UUID id(int n) {
        return UUID.fromString("00000000-0000-0000-0000-%012x".formatted(n));
    }
}
