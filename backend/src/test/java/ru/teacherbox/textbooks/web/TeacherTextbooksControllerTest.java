package ru.teacherbox.textbooks.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ru.teacherbox.testing.FakeUserDirectory;
import ru.teacherbox.testing.TestUsers;
import ru.teacherbox.textbooks.TestFiles;
import ru.teacherbox.textbooks.TextbooksIntegrationTest;

@TextbooksIntegrationTest
class TeacherTextbooksControllerTest {

    @Autowired
    MockMvcTester mvc;

    @Autowired
    FakeUserDirectory directory;

    @Test
    void uploadsAudioAndVideoWithProperContentTypesAndRejectsPageCutOuts() throws Exception {
        record Sample(String filename, String clientType, byte[] bytes, String kind, String expectedFormat,
                String expectedType) {
        }
        var samples = new Sample[] {
            new Sample("track.mp3", "audio/mpeg", TestFiles.mp3(), "AUDIO", "AUDIO", "audio/mpeg"),
            new Sample("sound.wav", "audio/wav", TestFiles.wav(), "AUDIO", "AUDIO", "audio/wav"),
            new Sample("voice.ogg", "audio/ogg", TestFiles.ogg(), "AUDIO", "AUDIO", "audio/ogg"),
            new Sample("voice.webm", "audio/webm", TestFiles.webm(), "AUDIO", "AUDIO", "audio/webm"),
            new Sample("voice.m4a", "audio/mp4", TestFiles.m4a(), "AUDIO", "AUDIO", "audio/mp4"),
            new Sample("voice.aac", "audio/aac", TestFiles.aac(), "AUDIO", "AUDIO", "audio/aac"),
            new Sample("lossless.flac", "audio/flac", TestFiles.flac(), "AUDIO", "AUDIO", "audio/flac"),
            new Sample("lesson.mp4", "video/mp4", TestFiles.mp4(), "VIDEO", "VIDEO", "video/mp4"),
            new Sample("lesson.webm", "video/webm", TestFiles.webm(), "VIDEO", "VIDEO", "video/webm"),
            new Sample("clip.mov", "video/quicktime", TestFiles.mov(), "VIDEO", "VIDEO", "video/quicktime"),
            new Sample("clip.m4v", "video/x-m4v", TestFiles.m4v(), "VIDEO", "VIDEO", "video/mp4"),
            new Sample("legacy.avi", "video/x-msvideo", TestFiles.avi(), "VIDEO", "VIDEO", "video/x-msvideo"),
            new Sample("legacy.mpg", "video/mpeg", TestFiles.mpg(), "VIDEO", "VIDEO", "video/mpeg"),
            new Sample("legacy.wmv", "video/x-ms-wmv", TestFiles.wmv(), "VIDEO", "VIDEO", "video/x-ms-wmv"),
            new Sample("legacy.flv", "video/x-flv", TestFiles.flv(), "VIDEO", "VIDEO", "video/x-flv"),
            new Sample("film.mkv", "video/x-matroska", TestFiles.mkv(), "VIDEO", "VIDEO", "video/x-matroska")
        };

        for (Sample sample : samples) {
            MockMultipartFile file = new MockMultipartFile("file", sample.filename(), sample.clientType(),
                    sample.bytes());
            MvcTestResult created = mvc.post().uri("/api/teacher/textbooks").with(teacher()).multipart().file(file)
                    .param("kind", sample.kind())
                    .param("title", sample.filename())
                    .param("pageCount", "99")
                    .exchange();

            assertThat(created).as(sample.filename()).hasStatus(HttpStatus.CREATED).bodyJson().satisfies(json -> {
                assertThat(json).extractingPath("$.kind").isEqualTo(sample.kind());
                assertThat(json).extractingPath("$.format").isEqualTo(sample.expectedFormat());
                assertThat(json).extractingPath("$.contentType").isEqualTo(sample.expectedType());
                assertThat(json).extractingPath("$.pageCount").isNull();
                assertThat(json).extractingPath("$.hasCover").isEqualTo(false);
            });
            String id = JsonPath.read(created.getResponse().getContentAsString(), "$.id");

            MvcTestResult fileRes = mvc.get().uri("/api/teacher/textbooks/" + id + "/file").with(teacher()).exchange();
            assertThat(fileRes).hasStatusOk()
                    .hasContentType(sample.expectedType())
                    .hasHeader("Accept-Ranges", "bytes")
                    .hasHeader("X-Content-Type-Options", "nosniff");
            assertThat(fileRes.getResponse().getContentAsByteArray()).isEqualTo(sample.bytes());

            MvcTestResult rangeRes = mvc.get().uri("/api/teacher/textbooks/" + id + "/file").with(teacher())
                    .header("Range", "bytes=0-3").exchange();
            assertThat(rangeRes).hasStatus(HttpStatus.PARTIAL_CONTENT)
                    .hasContentType(sample.expectedType())
                    .hasHeader("Content-Range", "bytes 0-3/" + sample.bytes().length);

            assertThat(mvc.get().uri("/api/teacher/textbooks/" + id + "/pages/1").with(teacher()))
                    .hasStatus(HttpStatus.UNPROCESSABLE_CONTENT).bodyJson().extractingPath("$.code")
                    .isEqualTo("textbooks.not-paged");

            assertThat(mvc.get().uri("/api/teacher/textbooks/" + id + "/cover").with(teacher()))
                    .hasStatus(HttpStatus.NOT_FOUND).bodyJson().extractingPath("$.code")
                    .isEqualTo("textbooks.cover-not-found");
        }
    }

    @Test
    void rejectsSpoofedMediaFilesAndAllowsUpdatingKindWithoutPageCount() throws Exception {
        MockMultipartFile spoofed = new MockMultipartFile("file", "fake.mp4", "video/mp4",
                "<svg/>".getBytes(StandardCharsets.UTF_8));
        assertThat(mvc.post().uri("/api/teacher/textbooks").with(teacher()).multipart().file(spoofed)
                .param("kind", "VIDEO").param("title", "Подделка"))
                .hasStatus(HttpStatus.UNPROCESSABLE_CONTENT).bodyJson().extractingPath("$.code")
                .isEqualTo("textbooks.file-type-not-allowed");

        MockMultipartFile audio = new MockMultipartFile("file", "audio.mp3", "application/octet-stream",
                TestFiles.mp3());
        MvcTestResult created = mvc.post().uri("/api/teacher/textbooks").with(teacher()).multipart().file(audio)
                .param("kind", "AUDIO").param("title", "Аудио").exchange();
        String id = JsonPath.read(created.getResponse().getContentAsString(), "$.id");

        assertThat(mvc.put().uri("/api/teacher/textbooks/" + id).with(teacher())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"kind\":\"VIDEO\",\"title\":\"Видео\",\"pageCount\":10,\"version\":0}"))
                .hasStatusOk().bodyJson().satisfies(json -> {
                    assertThat(json).extractingPath("$.kind").isEqualTo("VIDEO");
                    assertThat(json).extractingPath("$.pageCount").isNull();
                });

        UUID student = directory.addStudent("Ученик");
        assertThat(mvc.get().uri("/api/teacher/textbooks").with(TestUsers.student(student)))
                .hasStatus(HttpStatus.FORBIDDEN);
    }

    private RequestPostProcessor teacher() {
        return TestUsers.teacher(directory.teacherId());
    }
}
