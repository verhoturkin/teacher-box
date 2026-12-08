package ru.teacherbox.billing.api;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import ru.teacherbox.shared.money.Money;

/**
 * A lesson was added to the log and charged to the student.
 *
 * @param missed       {@code true} if the student missed the lesson without notice (still charged)
 * @param balanceAfter  student balance after the charge (negative = debt)
 * @param previousPrice the price of the charge this one replaced when the outcome was re-marked in the
 *                      schedule (that charge is cancelled with no {@link LessonCancelled}); {@code null}
 *                      for a new charge
 */
public record LessonRecorded(
        UUID lessonId,
        UUID studentId,
        LocalDate lessonDate,
        int durationMinutes,
        Money price,
        boolean missed,
        Money balanceAfter,
        @Nullable Money previousPrice,
        Instant occurredAt) {

    public LessonRecorded(UUID lessonId, UUID studentId, LocalDate lessonDate, int durationMinutes, Money price,
            boolean missed, Money balanceAfter, Instant occurredAt) {
        this(lessonId, studentId, lessonDate, durationMinutes, price, missed, balanceAfter, null, occurredAt);
    }
}
