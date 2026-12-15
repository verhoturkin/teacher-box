package ru.teacherbox.textbooks.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ru.teacherbox.testing.FakeUserDirectory;
import ru.teacherbox.testing.TestUsers;
import ru.teacherbox.textbooks.TestFiles;
import ru.teacherbox.textbooks.TextbooksIntegrationTest;

@TextbooksIntegrationTest
class MyTextbooksControllerTest {

    @Autowired
    MockMvcTester mvc;

    @Autowired
    FakeUserDirectory directory;

    @Test
    void studentSeesAndStreamsAssignedAudioAndVideoWhileStrangerGetsNotFound() throws Exception {
        UUID anna = directory.addStudent("Анна");
        UUID stranger = directory.addStudent("Чужой");

        byte[] mp3 = TestFiles.mp3();
        MvcTestResult audioCreated = mvc.post().uri("/api/teacher/textbooks").with(teacher()).multipart()
                .file(new MockMultipartFile("file", "listening.mp3", "audio/mpeg", mp3))
                .param("kind", "AUDIO")
                .param("title", "Аудирование")
                .param("studentIds", anna.toString())
                .exchange();
        assertThat(audioCreated).hasStatus(HttpStatus.CREATED);
        String audioId = JsonPath.read(audioCreated.getResponse().getContentAsString(), "$.id");

        byte[] mp4 = TestFiles.mp4();
        MvcTestResult videoCreated = mvc.post().uri("/api/teacher/textbooks").with(teacher()).multipart()
                .file(new MockMultipartFile("file", "grammar.mp4", "video/mp4", mp4))
                .param("kind", "VIDEO")
                .param("title", "Видеоурок")
                .param("studentIds", anna.toString())
                .exchange();
        assertThat(videoCreated).hasStatus(HttpStatus.CREATED);
        String videoId = JsonPath.read(videoCreated.getResponse().getContentAsString(), "$.id");

        assertThat(mvc.get().uri("/api/me/textbooks").with(TestUsers.student(anna))).hasStatusOk().bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$[?(@.id == '%s')].kind".formatted(audioId)).asArray()
                            .containsExactly("AUDIO");
                    assertThat(json).extractingPath("$[?(@.id == '%s')].format".formatted(audioId)).asArray()
                            .containsExactly("AUDIO");
                    assertThat(json).extractingPath("$[?(@.id == '%s')].hasCover".formatted(audioId)).asArray()
                            .containsExactly(false);
                    assertThat(json).extractingPath("$[?(@.id == '%s')].pageCount".formatted(audioId)).asArray()
                            .containsExactly((Object) null);

                    assertThat(json).extractingPath("$[?(@.id == '%s')].kind".formatted(videoId)).asArray()
                            .containsExactly("VIDEO");
                    assertThat(json).extractingPath("$[?(@.id == '%s')].format".formatted(videoId)).asArray()
                            .containsExactly("VIDEO");
                    assertThat(json).extractingPath("$[?(@.id == '%s')].hasCover".formatted(videoId)).asArray()
                            .containsExactly(false);
                });

        MvcTestResult fullAudio = mvc.get().uri("/api/me/textbooks/" + audioId + "/file")
                .with(TestUsers.student(anna)).exchange();
        assertThat(fullAudio).hasStatusOk()
                .hasContentType("audio/mpeg")
                .hasHeader("Accept-Ranges", "bytes");
        assertThat(fullAudio.getResponse().getContentAsByteArray()).isEqualTo(mp3);

        MvcTestResult partialVideo = mvc.get().uri("/api/me/textbooks/" + videoId + "/file")
                .with(TestUsers.student(anna))
                .header("Range", "bytes=0-7")
                .exchange();
        assertThat(partialVideo).hasStatus(HttpStatus.PARTIAL_CONTENT)
                .hasContentType("video/mp4")
                .hasHeader("Content-Range", "bytes 0-7/" + mp4.length);

        assertThat(mvc.get().uri("/api/me/textbooks/" + audioId + "/cover").with(TestUsers.student(anna)))
                .hasStatus(HttpStatus.NOT_FOUND).bodyJson().extractingPath("$.code")
                .isEqualTo("textbooks.cover-not-found");

        assertThat(mvc.get().uri("/api/me/textbooks/" + audioId + "/file").with(TestUsers.student(stranger)))
                .hasStatus(HttpStatus.NOT_FOUND);
        assertThat(mvc.get().uri("/api/me/textbooks/" + videoId + "/file").with(TestUsers.student(stranger)))
                .hasStatus(HttpStatus.NOT_FOUND);
        assertThat(mvc.get().uri("/api/me/textbooks").with(teacher())).hasStatus(HttpStatus.FORBIDDEN);
    }

    private RequestPostProcessor teacher() {
        return TestUsers.teacher(directory.teacherId());
    }
}
