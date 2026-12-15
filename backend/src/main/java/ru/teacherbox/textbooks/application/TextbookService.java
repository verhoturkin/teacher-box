package ru.teacherbox.textbooks.application;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.InputStreamSource;
import org.springframework.core.io.Resource;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.teacherbox.identity.api.GroupSummary;
import ru.teacherbox.identity.api.StudentGroups;
import ru.teacherbox.identity.api.StudentSummary;
import ru.teacherbox.identity.api.UserDirectory;
import ru.teacherbox.shared.Ids;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.files.FileStorage;
import ru.teacherbox.shared.files.StoredFile;
import ru.teacherbox.shared.security.CurrentUser;
import ru.teacherbox.shared.security.Role;
import ru.teacherbox.textbooks.api.PageRanges;
import ru.teacherbox.textbooks.api.TextbookContent;
import ru.teacherbox.textbooks.api.TextbookFormat;
import ru.teacherbox.textbooks.api.TextbookKind;
import ru.teacherbox.textbooks.domain.MemberType;
import ru.teacherbox.textbooks.domain.Textbook;
import ru.teacherbox.textbooks.domain.TextbookFile;
import ru.teacherbox.textbooks.domain.TextbookFiles;
import ru.teacherbox.textbooks.domain.TextbookFiles.FileType;
import ru.teacherbox.textbooks.domain.TextbookMember;
import ru.teacherbox.textbooks.persistence.TextbookRepository;

/** Textbooks, their files and who may open them (ADR-0033). */
@Service
public class TextbookService {

    static final String NAMESPACE = "textbooks";

    /** A file received from a client; its name is cleaned before it is stored. */
    public record Upload(@Nullable String filename, @Nullable String contentType, long size,
            InputStreamSource content) {
        public Upload(@Nullable String filename, long size, InputStreamSource content) {
            this(filename, null, size, content);
        }
    }

    /** A student, a group or a course of a textbook; the name is missing when it is gone. */
    public record MemberView(MemberType type, UUID id, @Nullable String name) {
    }

    /**
     * @param courseId   the course of the textbook (ADR-0071); {@code null} — none
     * @param courseName its name
     * @param hasCover   a PDF and an image have a cover ({@link #cover}), documents, audio and video have none
     */
    public record TextbookView(UUID id, TextbookKind kind, String title, @Nullable UUID courseId,
            @Nullable String courseName,
            @Nullable Integer pageCount, TextbookFormat format, String filename, String contentType, long size,
            boolean hasCover, List<MemberView> members, Instant createdAt, Instant updatedAt, long version) {
    }

    /**
     * A textbook of a student.
     *
     * @param courseName the course of the textbook; {@code null} — none
     * @param groupNames the student's groups the textbook is shared with (empty when it is only the student's own)
     */
    public record MyTextbookView(UUID id, TextbookKind kind, String title, @Nullable String courseName,
            @Nullable Integer pageCount, TextbookFormat format, String filename, long size, boolean hasCover,
            List<String> groupNames, Instant updatedAt) {
    }

    /** A cover picture. */
    public record Cover(String contentType, Resource content) {
    }

    /** A page as a picture. */
    public record PagePicture(String contentType, Resource content) {
    }

    private final TextbookRepository textbooks;
    private final FileStorage storage;
    private final PdfPages pdf;
    private final UserDirectory users;
    private final StudentGroups groups;
    private final CourseService courses;
    private final Clock clock;

    public TextbookService(TextbookRepository textbooks, FileStorage storage, PdfPages pdf, UserDirectory users,
            StudentGroups groups, CourseService courses, Clock clock) {
        this.courses = courses;
        this.textbooks = textbooks;
        this.storage = storage;
        this.pdf = pdf;
        this.users = users;
        this.groups = groups;
        this.clock = clock;
    }

    /** All textbooks, newest first. */
    @Transactional(readOnly = true)
    public List<TextbookView> list() {
        return views(textbooks.findAll());
    }

    /**
     * @param courseId  the course of the textbook; {@code null} — none
     * @param courseIds the courses whose students get the textbook (ADR-0071)
     */
    @Transactional
    public TextbookView create(TextbookKind kind, String title, @Nullable UUID courseId, @Nullable Integer pageCount,
            Upload upload, Collection<UUID> studentIds, Collection<UUID> groupIds, Collection<UUID> courseIds) {
        Set<TextbookMember> members = members(studentIds, groupIds, courseIds);
        requireCourse(courseId);
        requireCurrent(members);
        StoredUpload stored = store(upload);
        try {
            Textbook textbook = Textbook.created(Ids.newId(), kind, title, courseId, pageCount, stored.file(),
                    stored.pages(), clock.instant());
            textbooks.insert(textbook, members);
            makeCover(textbook);
            return views(List.of(textbook)).getFirst();
        } catch (RuntimeException e) {
            storage.delete(NAMESPACE, stored.file().key());
            throw e;
        }
    }

    /**
     * New members must be current students, active groups and courses; the students and groups the textbook
     * already has stay even if they left.
     *
     * @throws OptimisticLockingFailureException if the textbook was changed after {@code expectedVersion}
     */
    @Transactional
    public TextbookView change(UUID textbookId, TextbookKind kind, String title, @Nullable UUID courseId,
            @Nullable Integer pageCount, Collection<UUID> studentIds, Collection<UUID> groupIds,
            Collection<UUID> courseIds, long expectedVersion) {
        Textbook textbook = expected(find(textbookId), expectedVersion);
        Set<TextbookMember> members = members(studentIds, groupIds, courseIds);
        requireCourse(courseId);
        Set<TextbookMember> added = new LinkedHashSet<>(members);
        textbooks.findMembers(textbookId).forEach(added::remove);
        requireCurrent(added);
        Textbook saved = textbooks.update(textbook.changed(kind, title, courseId, pageCount, clock.instant()),
                Optional.of(members));
        return views(List.of(saved)).getFirst();
    }

    /**
     * Puts another file in place of the textbook's; the old one is deleted.
     *
     * @throws OptimisticLockingFailureException if the textbook was changed after {@code expectedVersion}
     */
    @Transactional
    public TextbookView replaceFile(UUID textbookId, Upload upload, long expectedVersion) {
        Textbook textbook = expected(find(textbookId), expectedVersion);
        StoredUpload stored = store(upload);
        Textbook saved;
        Optional<String> oldCover = textbooks.findCoverKey(textbookId);
        try {
            saved = textbooks.update(textbook.withFile(stored.file(), stored.pages(), clock.instant()),
                    Optional.empty());
            textbooks.setCoverKey(textbookId, null);
            makeCover(saved);
        } catch (RuntimeException e) {
            storage.delete(NAMESPACE, stored.file().key());
            throw e;
        }
        storage.delete(NAMESPACE, textbook.file().key());
        oldCover.ifPresent(key -> storage.delete(NAMESPACE, key));
        return views(List.of(saved)).getFirst();
    }

    /** Deletes the textbook with its file. */
    @Transactional
    public void remove(UUID textbookId) {
        Textbook textbook = find(textbookId);
        Optional<String> cover = textbooks.findCoverKey(textbookId);
        textbooks.delete(textbookId);
        storage.delete(NAMESPACE, textbook.file().key());
        cover.ifPresent(key -> storage.delete(NAMESPACE, key));
    }

    /**
     * The cover of a textbook the user may open: the first page of a PDF as a thumbnail (made once, kept in
     * the storage), an image as it is. Documents, audio and video have none: 404.
     */
    @Transactional
    public Cover cover(CurrentUser user, UUID textbookId) {
        Textbook textbook = find(textbookId);
        if (!mayAccess(user, textbook)) {
            throw notFound();
        }
        return switch (textbook.file().format()) {
            case IMAGE -> new Cover(textbook.file().contentType(), load(textbook));
            case PDF -> new Cover("image/png", storage.load(NAMESPACE, makeCover(textbook)));
            case DOCUMENT, AUDIO, VIDEO -> throw new NotFoundException("textbooks.cover-not-found",
                    "This file has no cover");
        };
    }

    /**
     * The teacher opens any textbook; a student — one they are a member of, directly, through a current group
     * or through the current course of either (ADR-0071). Anyone else gets 404, as if the textbook did not
     * exist.
     */
    @Transactional(readOnly = true)
    public TextbookContent download(CurrentUser user, UUID textbookId) {
        Textbook textbook = find(textbookId);
        if (!mayAccess(user, textbook)) {
            throw notFound();
        }
        return whole(textbook);
    }

    /** The teacher's picture of a page: a PDF page rendered, an image as it is. */
    @Transactional(readOnly = true)
    public PagePicture page(UUID textbookId, int page) {
        Textbook textbook = find(textbookId);
        return switch (textbook.file().format()) {
            case IMAGE -> {
                if (page != 1) {
                    throw pageNotFound();
                }
                yield new PagePicture(textbook.file().contentType(), load(textbook));
            }
            case PDF -> new PagePicture("image/png", new ByteArrayResource(pdf.picture(load(textbook), page)));
            case DOCUMENT, AUDIO, VIDEO -> throw notPaged();
        };
    }

    /** The file for the given pages: a PDF cut to them, any other file whole. */
    @Transactional(readOnly = true)
    public TextbookContent content(UUID textbookId, PageRanges pages) {
        Textbook textbook = find(textbookId);
        if (textbook.file().format() != TextbookFormat.PDF) {
            return whole(textbook);
        }
        byte[] cut = pdf.cut(load(textbook), pages.pages());
        return new TextbookContent(baseName(textbook.file().filename()) + " (с. " + pages.text() + ").pdf",
                textbook.file().contentType(), cut.length, new ByteArrayResource(cut));
    }

    /**
     * The student's own textbooks, those of their current groups and those shared with the current course of
     * either, newest change first.
     */
    @Transactional(readOnly = true)
    public List<MyTextbookView> studentTextbooks(UUID studentId) {
        Map<UUID, String> mine = withGroups(studentId);
        Set<UUID> memberIds = new HashSet<>(mine.keySet());
        memberIds.addAll(courses.coursesOf(studentId, mine.keySet()));
        List<Textbook> found = textbooks.findByIds(textbooks.findIdsByMembers(memberIds));
        Map<UUID, List<TextbookMember>> members = textbooks.findMembers(found.stream().map(Textbook::id).toList());
        Map<UUID, String> courseNames = courseNames(found);
        return found.stream()
                .map(textbook -> new MyTextbookView(textbook.id(), textbook.kind(), textbook.title(),
                        textbook.courseId() == null ? null : courseNames.get(textbook.courseId()), textbook.pageCount(), textbook.file().format(),
                        textbook.file().filename(), textbook.file().size(), hasCover(textbook),
                        members.getOrDefault(textbook.id(), List.of()).stream()
                                .filter(member -> member.type() == MemberType.GROUP)
                                .map(member -> mine.get(member.id()))
                                .filter(Objects::nonNull)
                                .toList(),
                        textbook.updatedAt()))
                .sorted(Comparator.comparing(MyTextbookView::updatedAt).reversed())
                .toList();
    }

    TextbookContent whole(UUID textbookId) {
        return whole(find(textbookId));
    }

    Optional<Textbook> findOptional(UUID textbookId) {
        return textbooks.findById(textbookId);
    }

    List<Textbook> findAll(Collection<UUID> textbookIds) {
        return textbooks.findByIds(textbookIds);
    }

    /** The names of the textbooks' courses by course id. */
    Map<UUID, String> coursesOf(List<Textbook> found) {
        return courseNames(found);
    }

    static NotFoundException notFound() {
        return new NotFoundException("textbooks.textbook-not-found", "Textbook not found");
    }

    static NotFoundException pageNotFound() {
        return new NotFoundException("textbooks.page-not-found", "The textbook has no such page");
    }

    private static BusinessRuleException notPaged() {
        return new BusinessRuleException("textbooks.not-paged", "Pages of this file cannot be shown");
    }

    private Textbook find(UUID textbookId) {
        return textbooks.findById(textbookId).orElseThrow(TextbookService::notFound);
    }

    private static Textbook expected(Textbook textbook, long expectedVersion) {
        if (textbook.version() != expectedVersion) {
            throw new OptimisticLockingFailureException("Textbook " + textbook.id() + " was modified");
        }
        return textbook;
    }

    private boolean mayAccess(CurrentUser user, Textbook textbook) {
        if (user.isTeacher()) {
            return true;
        }
        if (user.role() != Role.STUDENT) {
            return false;
        }
        Set<UUID> memberIds = textbooks.findMembers(textbook.id()).stream().map(TextbookMember::id)
                .collect(Collectors.toSet());
        if (memberIds.contains(user.id())) {
            return true;
        }
        List<UUID> groupIds = groups.groupsOf(user.id()).stream().map(GroupSummary::id).toList();
        return groupIds.stream().anyMatch(memberIds::contains)
                || courses.coursesOf(user.id(), groupIds).stream().anyMatch(memberIds::contains);
    }

    private Map<UUID, String> courseNames(List<Textbook> found) {
        return courses.names(found.stream().map(Textbook::courseId).filter(Objects::nonNull).toList());
    }

    private void requireCourse(@Nullable UUID courseId) {
        if (courseId != null) {
            courses.find(courseId);
        }
    }

    private static boolean hasCover(Textbook textbook) {
        TextbookFormat format = textbook.file().format();
        return format == TextbookFormat.IMAGE || format == TextbookFormat.PDF;
    }

    /** The key of the PDF's cover file: made from the first page when the textbook has none yet. */
    private String makeCover(Textbook textbook) {
        Optional<String> kept = textbooks.findCoverKey(textbook.id());
        if (kept.isPresent() || textbook.file().format() != TextbookFormat.PDF) {
            return kept.orElse("");
        }
        byte[] picture = pdf.cover(load(textbook));
        String key = storage.store(NAMESPACE, new ByteArrayInputStream(picture)).key();
        textbooks.setCoverKey(textbook.id(), key);
        return key;
    }

    private TextbookContent whole(Textbook textbook) {
        TextbookFile file = textbook.file();
        return new TextbookContent(file.filename(), file.contentType(), file.size(), load(textbook));
    }

    private Resource load(Textbook textbook) {
        return storage.load(NAMESPACE, textbook.file().key());
    }

    private record StoredUpload(TextbookFile file, int pages) {
    }

    /** Checks the file by its first bytes, stores it and counts the pages of a PDF. */
    private StoredUpload store(Upload upload) {
        TextbookFiles.checkSize(upload.size());
        String filename = TextbookFiles.cleanFilename(upload.filename());
        StoredFile stored;
        FileType type;
        try (InputStream input = new BufferedInputStream(upload.content().getInputStream())) {
            input.mark(TextbookFiles.HEAD);
            byte[] head = input.readNBytes(TextbookFiles.HEAD);
            input.reset();
            type = TextbookFiles.typeOf(filename, head, upload.contentType());
            stored = storage.store(NAMESPACE, input);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read an uploaded textbook", e);
        }
        TextbookFile file = new TextbookFile(stored.key(), filename, type.contentType(), stored.size(), type.format());
        if (type.format() != TextbookFormat.PDF) {
            return new StoredUpload(file, 1);
        }
        try {
            return new StoredUpload(file, pdf.count(storage.load(NAMESPACE, stored.key())));
        } catch (RuntimeException e) {
            storage.delete(NAMESPACE, stored.key());
            throw e;
        }
    }

    private static String baseName(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot <= 0 ? filename : filename.substring(0, dot);
    }

    /** The student (with an empty name) and their current groups by id. */
    private Map<UUID, String> withGroups(UUID studentId) {
        Map<UUID, String> ids = groups.groupsOf(studentId).stream()
                .collect(Collectors.toMap(GroupSummary::id, GroupSummary::name));
        ids.put(studentId, "");
        return ids;
    }

    private List<TextbookView> views(List<Textbook> found) {
        Map<UUID, List<TextbookMember>> members = textbooks.findMembers(found.stream().map(Textbook::id).toList());
        Set<UUID> memberIds = new HashSet<>();
        members.values().forEach(list -> list.forEach(member -> memberIds.add(member.id())));
        Map<UUID, String> names = new HashMap<>(users.findStudents(memberIds).stream()
                .collect(Collectors.toMap(StudentSummary::id, StudentSummary::displayName)));
        groups.findGroups(memberIds).forEach(group -> names.put(group.id(), group.name()));
        Map<UUID, String> courseNames = courseNames(found);
        names.putAll(courses.names(memberIds));
        return found.stream()
                .map(textbook -> new TextbookView(textbook.id(), textbook.kind(), textbook.title(),
                        textbook.courseId(),
                        textbook.courseId() == null ? null : courseNames.get(textbook.courseId()),
                        textbook.pageCount(), textbook.file().format(), textbook.file().filename(),
                        textbook.file().contentType(), textbook.file().size(), hasCover(textbook),
                        members.getOrDefault(textbook.id(), List.of()).stream()
                                .map(member -> new MemberView(member.type(), member.id(), names.get(member.id())))
                                .toList(),
                        textbook.createdAt(), textbook.updatedAt(), textbook.version()))
                .toList();
    }

    private static Set<TextbookMember> members(Collection<UUID> studentIds, Collection<UUID> groupIds,
            Collection<UUID> courseIds) {
        Set<TextbookMember> members = new LinkedHashSet<>();
        studentIds.forEach(id -> members.add(TextbookMember.student(id)));
        groupIds.forEach(id -> members.add(TextbookMember.group(id)));
        courseIds.forEach(id -> members.add(TextbookMember.course(id)));
        return members;
    }

    private void requireCurrent(Collection<TextbookMember> members) {
        List<UUID> studentIds = ids(members, MemberType.STUDENT);
        List<UUID> groupIds = ids(members, MemberType.GROUP);
        Set<UUID> current = users.findStudents(studentIds).stream().filter(StudentSummary::isCurrent)
                .map(StudentSummary::id).collect(Collectors.toSet());
        if (!current.containsAll(studentIds)) {
            throw new NotFoundException("textbooks.student-not-found", "Student not found");
        }
        Set<UUID> active = groups.findGroups(groupIds).stream().filter(group -> !group.archived())
                .map(GroupSummary::id).collect(Collectors.toSet());
        if (!active.containsAll(groupIds)) {
            throw new NotFoundException("textbooks.group-not-found", "Group not found");
        }
        courses.requireAll(ids(members, MemberType.COURSE));
    }

    private static List<UUID> ids(Collection<TextbookMember> members, MemberType type) {
        return members.stream().filter(member -> member.type() == type).map(TextbookMember::id).toList();
    }
}
