package ru.teacherbox.billing;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.StreamSupport;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.modulith.test.AssertablePublishedEvents;
import org.springframework.modulith.test.Scenario;
import ru.teacherbox.billing.application.BillingService;
import ru.teacherbox.billing.application.GroupPriceService;
import ru.teacherbox.billing.domain.Lesson;
import ru.teacherbox.billing.domain.LessonStatus;
import ru.teacherbox.billing.persistence.LessonRepository;
import ru.teacherbox.schedule.api.LessonCompleted;
import ru.teacherbox.schedule.api.LessonCompletionRevoked;
import ru.teacherbox.shared.i18n.Language;
import ru.teacherbox.shared.notice.NoticeRequested;
import ru.teacherbox.testing.FakeStudentGroups;
import ru.teacherbox.testing.FakeUserDirectory;

/** Outcomes marked in the schedule are charged once and revoked with their outcome. */
@BillingIntegrationTest
class ScheduleChargesIntegrationTests {

    private static final LocalDate DAY = LocalDate.of(2026, 10, 1);

    @Autowired
    LessonRepository lessons;

    @Autowired
    BillingService billing;

    @Autowired
    FakeUserDirectory directory;

    @Autowired
    FakeStudentGroups groups;

    @Autowired
    GroupPriceService groupPrices;

    @Test
    void chargesAMarkedLessonAtTheStudentsPrice(Scenario scenario) {
        UUID student = directory.addStudent("По расписанию");
        billing.openAccount(student);
        LessonCompleted completed = new LessonCompleted(UUID.randomUUID(), UUID.randomUUID(), student, null, DAY, 45,
                "Дроби", false, Instant.now());

        scenario.publish(completed)
                .andWaitForStateChange(() -> lessons.findByStudent(student), list -> !list.isEmpty())
                .andVerify(list -> {
                    Lesson lesson = list.getFirst();
                    assertThat(lesson.date()).isEqualTo(DAY);
                    assertThat(lesson.durationMinutes()).isEqualTo(45);
                    assertThat(lesson.price().amountMinor()).isEqualTo(150_000);
                    assertThat(lesson.topic()).isEqualTo("Дроби");
                    assertThat(lesson.status()).isEqualTo(LessonStatus.CONDUCTED);
                });

        billing.recordScheduledLesson(completed);
        assertThat(lessons.findByStudent(student)).as("the same outcome is charged once").hasSize(1);
    }

    @Test
    void revokedOutcomeCancelsTheCharge(Scenario scenario) {
        UUID student = directory.addStudent("Передумали");
        billing.openAccount(student);
        UUID completion = UUID.randomUUID();
        UUID lessonId = UUID.randomUUID();
        billing.recordScheduledLesson(new LessonCompleted(completion, lessonId, student, null, DAY, 60, null, true,
                Instant.now()));
        assertThat(lessons.findByStudent(student).getFirst().status()).isEqualTo(LessonStatus.MISSED);

        scenario.publish(new LessonCompletionRevoked(completion, lessonId, student, Instant.now()))
                .andWaitForStateChange(() -> statuses(student), list -> list.contains(LessonStatus.CANCELLED))
                .andVerify(list -> assertThat(list).containsExactly(LessonStatus.CANCELLED));

        Lesson cancelled = lessons.findByStudent(student).getFirst();
        assertThat(cancelled.cancelReason()).isEqualTo("Итог занятия изменён в расписании");
        billing.revokeScheduledLesson(new LessonCompletionRevoked(completion, lessonId, student, Instant.now()));
        billing.revokeScheduledLesson(new LessonCompletionRevoked(UUID.randomUUID(), lessonId, student,
                Instant.now()));
        assertThat(statuses(student)).as("revoking twice or an unknown outcome changes nothing")
                .containsExactly(LessonStatus.CANCELLED);
    }

    @Test
    void chargesAGroupLessonAtThePriceOfTheGroup() {
        UUID student = directory.addStudent("В группе");
        UUID group = groups.addGroup("ОГЭ", student);
        groupPrices.change(group, 70_000);

        billing.recordScheduledLesson(new LessonCompleted(UUID.randomUUID(), UUID.randomUUID(), student, group, DAY,
                90, null, false, Instant.now()));

        assertThat(lessons.findByStudent(student)).singleElement()
                .extracting(lesson -> lesson.price().amountMinor()).isEqualTo(70_000L);
    }

    @Test
    void aRemarkAtTheSamePriceTellsTheStudentNothing(AssertablePublishedEvents events) {
        for (boolean revokeFirst : new boolean[] {true, false}) {
            UUID student = directory.addStudent("Перемаркировали " + revokeFirst);
            billing.openAccount(student);
            UUID lessonId = UUID.randomUUID();
            UUID first = UUID.randomUUID();
            UUID second = UUID.randomUUID();
            billing.recordScheduledLesson(completed(first, lessonId, student, null, false, null));
            long before = notices(events, student).size();

            remark(revokeFirst, first, second, lessonId, student, null);

            assertThat(statuses(student)).as("revoke first: " + revokeFirst)
                    .containsExactlyInAnyOrder(LessonStatus.CANCELLED, LessonStatus.MISSED);
            assertThat(notices(events, student)).as("revoke first: " + revokeFirst).hasSize((int) before);
        }
    }

    @Test
    void aRemarkAtAnotherPriceTellsTheChangedCharge(AssertablePublishedEvents events) {
        for (boolean revokeFirst : new boolean[] {true, false}) {
            UUID student = directory.addStudent("Подорожало " + revokeFirst);
            UUID group = groups.addGroup("Группа " + revokeFirst, student);
            groupPrices.change(group, 70_000);
            UUID lessonId = UUID.randomUUID();
            UUID first = UUID.randomUUID();
            UUID second = UUID.randomUUID();
            billing.recordScheduledLesson(completed(first, lessonId, student, group, false, null));
            long before = notices(events, student).size();
            groupPrices.change(group, 90_000);

            remark(revokeFirst, first, second, lessonId, student, group);

            List<NoticeRequested> written = notices(events, student);
            assertThat(written).as("revoke first: " + revokeFirst).hasSize((int) before + 1);
            NoticeRequested changed = written.getLast();
            assertThat(changed.kind()).isEqualTo("LESSON_RECORDED");
            assertThat(changed.text(Language.RU).title()).isEqualTo("Начисление за занятие 01.10.2026 изменено");
            assertThat(changed.text(Language.RU).body()).isEqualTo("Стоимость: 900 ₽. Задолженность: 900 ₽");
            assertThat(statuses(student)).containsExactlyInAnyOrder(LessonStatus.CANCELLED, LessonStatus.MISSED);
        }
    }

    /** The schedule publishes both events in one transaction; billing may get them in either order. */
    private void remark(boolean revokeFirst, UUID first, UUID second, UUID lessonId, UUID student,
            @Nullable UUID group) {
        LessonCompletionRevoked revoked = new LessonCompletionRevoked(first, lessonId, student, second,
                Instant.now());
        LessonCompleted completed = completed(second, lessonId, student, group, true, first);
        if (revokeFirst) {
            billing.revokeScheduledLesson(revoked);
            billing.recordScheduledLesson(completed);
        } else {
            billing.recordScheduledLesson(completed);
            billing.revokeScheduledLesson(revoked);
        }
        billing.recordScheduledLesson(completed);
        billing.revokeScheduledLesson(revoked);
    }

    private static LessonCompleted completed(UUID completion, UUID lessonId, UUID student, @Nullable UUID group,
            boolean missed, @Nullable UUID replaces) {
        return new LessonCompleted(completion, lessonId, student, group, DAY, 60, null, missed, replaces,
                Instant.now());
    }

    private static List<NoticeRequested> notices(AssertablePublishedEvents events, UUID student) {
        return StreamSupport.stream(events.ofType(NoticeRequested.class)
                .matching(notice -> notice.recipientId().equals(student)).spliterator(), false).toList();
    }

    private List<LessonStatus> statuses(UUID student) {
        return lessons.findByStudent(student).stream().map(Lesson::status).toList();
    }
}
