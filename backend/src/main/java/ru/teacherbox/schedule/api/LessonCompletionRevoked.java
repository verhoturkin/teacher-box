package ru.teacherbox.schedule.api;

import java.time.Instant;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A marked outcome was withdrawn (the lesson is planned again or gets another outcome).
 *
 * @param replacedBy the completion of the new outcome when the mark was changed, published in the
 *                   same transaction as its {@link LessonCompleted}; {@code null} when just withdrawn
 */
public record LessonCompletionRevoked(UUID completionId, UUID lessonId, UUID studentId,
        @Nullable UUID replacedBy, Instant occurredAt) {

    public LessonCompletionRevoked(UUID completionId, UUID lessonId, UUID studentId, Instant occurredAt) {
        this(completionId, lessonId, studentId, null, occurredAt);
    }
}
