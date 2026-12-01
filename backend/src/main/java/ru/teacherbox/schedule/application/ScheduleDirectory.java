package ru.teacherbox.schedule.application;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import ru.teacherbox.identity.api.GroupSummary;
import ru.teacherbox.identity.api.GuardianSummary;
import ru.teacherbox.identity.api.Guardians;
import ru.teacherbox.identity.api.StudentGroups;
import ru.teacherbox.identity.api.StudentSummary;
import ru.teacherbox.identity.api.UserDirectory;
import ru.teacherbox.meetings.api.MeetingRooms;
import ru.teacherbox.schedule.domain.ChangeRequest;
import ru.teacherbox.schedule.domain.Lesson;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.i18n.Language;

/** Students and groups of identity as the schedule needs them: names and checks. */
@Component
public class ScheduleDirectory {

    private final UserDirectory users;
    private final StudentGroups groups;
    private final MeetingRooms rooms;
    private final Guardians guardians;

    public ScheduleDirectory(UserDirectory users, StudentGroups groups, MeetingRooms rooms, Guardians guardians) {
        this.users = users;
        this.groups = groups;
        this.rooms = rooms;
        this.guardians = guardians;
    }

    /** Names for the participants and groups of the lessons and the links of their rooms. */
    public ScheduleNames namesOf(Collection<Lesson> lessons) {
        Set<UUID> students = new HashSet<>();
        Set<UUID> groupIds = new HashSet<>();
        Set<UUID> owners = new HashSet<>();
        for (Lesson lesson : lessons) {
            students.addAll(lesson.studentIds());
            UUID groupId = lesson.groupId();
            if (groupId != null) {
                groupIds.add(groupId);
                owners.add(groupId);
            } else {
                owners.add(lesson.studentId());
            }
        }
        ScheduleNames names = names(students, groupIds);
        return owners.isEmpty() ? names : names.withRooms(rooms.links(owners));
    }

    /** Names for the given students and groups. */
    public ScheduleNames names(Collection<UUID> studentIds, Collection<UUID> groupIds) {
        List<StudentSummary> students = users.findStudents(Set.copyOf(studentIds));
        Map<UUID, String> avatars = new HashMap<>();
        for (StudentSummary student : students) {
            String avatar = student.avatar();
            if (avatar != null) {
                avatars.put(student.id(), avatar);
            }
        }
        return new ScheduleNames(
                students.stream().collect(Collectors.toMap(StudentSummary::id, StudentSummary::displayName)),
                groups.findGroups(Set.copyOf(groupIds)).stream()
                        .collect(Collectors.toMap(GroupSummary::id, GroupSummary::name)),
                Map.of(), avatars);
    }

    /** A student who can get lessons (not deactivated). */
    public StudentSummary currentStudent(UUID studentId) {
        return users.findStudent(studentId)
                .filter(StudentSummary::isCurrent)
                .orElseThrow(() -> new NotFoundException("schedule.student-not-found", "Student not found"));
    }

    /** A group that can get lessons (not archived). */
    public GroupSummary currentGroup(UUID groupId) {
        return groups.findGroup(groupId)
                .filter(group -> !group.archived())
                .orElseThrow(() -> new NotFoundException("schedule.group-not-found", "Group not found"));
    }

    /** The current members of a group in their order, or none for an archived or unknown group. */
    public List<UUID> membersOf(UUID groupId) {
        return groups.findGroup(groupId)
                .filter(group -> !group.archived())
                .map(this::currentMembers)
                .orElse(List.of());
    }

    /** The members of the group who can get lessons, in their order: a deactivated student stays a member. */
    public List<UUID> currentMembers(GroupSummary group) {
        Set<UUID> current = users.findStudents(group.memberIds()).stream()
                .filter(StudentSummary::isCurrent)
                .map(StudentSummary::id)
                .collect(Collectors.toSet());
        return group.memberIds().stream().filter(current::contains).toList();
    }

    public UUID teacherId() {
        return users.teacherId();
    }

    /** The language the user chose: their calendars are written in it (ADR-0036). */
    public Language language(UUID userId) {
        return users.language(userId);
    }

    public boolean isCurrentStudent(UUID studentId) {
        return users.isCurrentStudent(studentId);
    }

    /**
     * Names of the guardians who sent some of the requests on a child's behalf (ADR-0069), by their ids; a guardian
     * no longer linked to the child is left out.
     */
    public Map<UUID, String> requesterNames(Collection<ChangeRequest> requests) {
        Map<UUID, String> names = new HashMap<>();
        Map<UUID, List<GuardianSummary>> byStudent = new HashMap<>();
        for (ChangeRequest request : requests) {
            UUID guardianId = request.guardianId();
            if (guardianId == null || names.containsKey(guardianId)) {
                continue;
            }
            byStudent.computeIfAbsent(request.studentId(), guardians::guardiansOf).stream()
                    .filter(guardian -> guardian.id().equals(guardianId))
                    .findFirst()
                    .ifPresent(guardian -> names.put(guardianId, guardian.displayName()));
        }
        return names;
    }

    /** {@code true} if the user is a guardian of this current student. */
    public boolean isGuardianOf(UUID guardianId, UUID studentId) {
        return guardians.isGuardianOf(guardianId, studentId);
    }

    /** The guardian's current children (ADR-0069); empty for anyone else. */
    public List<StudentSummary> childrenOf(UUID guardianId) {
        return guardians.childrenOf(guardianId);
    }
}
