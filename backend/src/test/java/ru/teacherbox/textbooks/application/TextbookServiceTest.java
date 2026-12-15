package ru.teacherbox.textbooks.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import ru.teacherbox.identity.api.StudentGroups;
import ru.teacherbox.identity.api.UserDirectory;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.files.FileStorage;
import ru.teacherbox.shared.files.StoredFile;
import ru.teacherbox.shared.security.CurrentUser;
import ru.teacherbox.shared.security.Role;
import ru.teacherbox.testing.MutableClock;
import ru.teacherbox.textbooks.TestFiles;
import ru.teacherbox.textbooks.api.PageRanges;
import ru.teacherbox.textbooks.api.TextbookContent;
import ru.teacherbox.textbooks.api.TextbookFormat;
import ru.teacherbox.textbooks.api.TextbookKind;
import ru.teacherbox.textbooks.application.TextbookService.TextbookView;
import ru.teacherbox.textbooks.application.TextbookService.Upload;
import ru.teacherbox.textbooks.domain.Textbook;
import ru.teacherbox.textbooks.domain.TextbookFile;
import ru.teacherbox.textbooks.domain.TextbookMember;
import ru.teacherbox.textbooks.persistence.TextbookRepository;

class TextbookServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-15T10:00:00Z");

    private final TextbookRepository repository = mock(TextbookRepository.class);
    private final FileStorage storage = mock(FileStorage.class);
    private final PdfPages pdf = mock(PdfPages.class);
    private final UserDirectory users = mock(UserDirectory.class);
    private final StudentGroups groups = mock(StudentGroups.class);
    private final CourseService courses = mock(CourseService.class);
    private final MutableClock clock = new MutableClock(NOW);
    private final TextbookService service = new TextbookService(repository, storage, pdf, users, groups, courses,
            clock);

    @Test
    void audioAndVideoHaveNoPageCountOrCoverAndRejectPageRendering() {
        byte[] mp3 = TestFiles.mp3();
        when(storage.store(eq(TextbookService.NAMESPACE), any())).thenReturn(new StoredFile("key-1", mp3.length, "s1"));
        when(repository.findMembers(any(List.class))).thenReturn(java.util.Map.of());

        TextbookView audio = service.create(TextbookKind.AUDIO, "Диалог 1", null, 42,
                new Upload("dialog.mp3", "audio/mpeg", mp3.length, new ByteArrayResource(mp3)),
                List.of(), List.of(), List.of());

        assertThat(audio.kind()).isEqualTo(TextbookKind.AUDIO);
        assertThat(audio.format()).isEqualTo(TextbookFormat.AUDIO);
        assertThat(audio.pageCount()).isNull();
        assertThat(audio.hasCover()).isFalse();
        assertThat(audio.contentType()).isEqualTo("audio/mpeg");

        byte[] mp4 = TestFiles.mp4();
        when(storage.store(eq(TextbookService.NAMESPACE), any())).thenReturn(new StoredFile("key-2", mp4.length, "s2"));

        TextbookView video = service.create(TextbookKind.VIDEO, "Урок 1", null, 15,
                new Upload("lesson.mp4", "video/mp4", mp4.length, new ByteArrayResource(mp4)),
                List.of(), List.of(), List.of());

        assertThat(video.kind()).isEqualTo(TextbookKind.VIDEO);
        assertThat(video.format()).isEqualTo(TextbookFormat.VIDEO);
        assertThat(video.pageCount()).isNull();
        assertThat(video.hasCover()).isFalse();
        assertThat(video.contentType()).isEqualTo("video/mp4");

        Textbook storedAudio = new Textbook(audio.id(), TextbookKind.AUDIO, "Диалог 1", null, null,
                new TextbookFile("key-1", "dialog.mp3", "audio/mpeg", mp3.length, TextbookFormat.AUDIO),
                NOW, NOW, 0);
        Textbook storedVideo = new Textbook(video.id(), TextbookKind.VIDEO, "Урок 1", null, null,
                new TextbookFile("key-2", "lesson.mp4", "video/mp4", mp4.length, TextbookFormat.VIDEO),
                NOW, NOW, 0);
        CurrentUser teacher = new CurrentUser(UUID.randomUUID(), Role.TEACHER, "Учитель");

        when(repository.findById(audio.id())).thenReturn(Optional.of(storedAudio));
        when(repository.findById(video.id())).thenReturn(Optional.of(storedVideo));
        when(storage.load(TextbookService.NAMESPACE, "key-1")).thenReturn(new ByteArrayResource(mp3));
        when(storage.load(TextbookService.NAMESPACE, "key-2")).thenReturn(new ByteArrayResource(mp4));

        assertThatThrownBy(() -> service.page(audio.id(), 1))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("code", "textbooks.not-paged");
        assertThatThrownBy(() -> service.page(video.id(), 1))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("code", "textbooks.not-paged");

        assertThatThrownBy(() -> service.cover(teacher, audio.id()))
                .isInstanceOf(NotFoundException.class)
                .hasFieldOrPropertyWithValue("code", "textbooks.cover-not-found");
        assertThatThrownBy(() -> service.cover(teacher, video.id()))
                .isInstanceOf(NotFoundException.class)
                .hasFieldOrPropertyWithValue("code", "textbooks.cover-not-found");

        TextbookContent audioWhole = service.content(audio.id(), PageRanges.parse("1-2"));
        assertThat(audioWhole.filename()).isEqualTo("dialog.mp3");
        assertThat(audioWhole.contentType()).isEqualTo("audio/mpeg");
    }

    @Test
    void replacingADocumentWithAudioClearsThePageCount() {
        UUID id = UUID.randomUUID();
        Textbook document = new Textbook(id, TextbookKind.WORKBOOK, "Тетрадь", null, 25,
                new TextbookFile("old", "wb.docx", "application/msword", 10, TextbookFormat.DOCUMENT),
                NOW, NOW, 0);
        byte[] ogg = TestFiles.ogg();
        when(repository.findById(id)).thenReturn(Optional.of(document));
        when(storage.store(eq(TextbookService.NAMESPACE), any())).thenReturn(new StoredFile("new", ogg.length, "s3"));
        when(repository.update(any(), eq(Optional.empty()))).thenAnswer(inv -> {
            Textbook updated = inv.getArgument(0);
            return new Textbook(updated.id(), updated.kind(), updated.title(), updated.courseId(),
                    updated.pageCount(), updated.file(), updated.createdAt(), updated.updatedAt(),
                    updated.version() + 1);
        });
        when(repository.findMembers(any(List.class))).thenReturn(java.util.Map.of());

        TextbookView updated = service.replaceFile(id, new Upload("voice.ogg", ogg.length,
                new ByteArrayResource(ogg)), 0);

        assertThat(updated.format()).isEqualTo(TextbookFormat.AUDIO);
        assertThat(updated.pageCount()).isNull();
        assertThat(updated.hasCover()).isFalse();
        verify(storage).delete(TextbookService.NAMESPACE, "old");
    }

    @Test
    void onlyMembersMayDownloadAudioOrVideo() {
        UUID textbookId = UUID.randomUUID();
        UUID owner = UUID.randomUUID();
        UUID stranger = UUID.randomUUID();
        byte[] mp3 = TestFiles.mp3();
        Textbook audio = new Textbook(textbookId, TextbookKind.AUDIO, "Аудио", null, null,
                new TextbookFile("k1", "a.mp3", "audio/mpeg", mp3.length, TextbookFormat.AUDIO), NOW, NOW, 0);
        when(repository.findById(textbookId)).thenReturn(Optional.of(audio));
        when(repository.findMembers(textbookId)).thenReturn(List.of(TextbookMember.student(owner)));
        when(storage.load(TextbookService.NAMESPACE, "k1")).thenReturn(new ByteArrayResource(mp3));

        assertThat(service.download(new CurrentUser(owner, Role.STUDENT, "Анна"), textbookId).contentType())
                .isEqualTo("audio/mpeg");
        assertThatThrownBy(() -> service.download(new CurrentUser(stranger, Role.STUDENT, "Чужой"), textbookId))
                .isInstanceOf(NotFoundException.class)
                .hasFieldOrPropertyWithValue("code", "textbooks.textbook-not-found");
    }
}
