package ru.teacherbox.boards;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Objects;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ru.teacherbox.testing.FakeStudentGroups;
import ru.teacherbox.testing.FakeUserDirectory;
import ru.teacherbox.testing.MutableClock;
import ru.teacherbox.testing.TestUsers;

/**
 * The preview picture of a board: any participant's editor uploads or clears it, and the teacher
 * and the board's students read it.
 */
@BoardsIntegrationTest
class BoardPreviewIntegrationTests {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 13, 'I', 'H', 'D', 'R'};
    private static final byte[] ANNA_PNG = {
            (byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 13, 'I', 'H', 'D', 'R', 1};
    private static final byte[] BORIS_PNG = {
            (byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 13, 'I', 'H', 'D', 'R', 2};

    @Autowired
    MockMvcTester mvc;

    @Autowired
    FakeUserDirectory directory;

    @Autowired
    FakeStudentGroups groups;

    @Autowired
    MutableClock clock;

    @Test
    void participantsUploadPreviewsAndTheBoardsReadersGetThem() throws UnsupportedEncodingException {
        UUID anna = directory.addStudent("Анна");
        UUID boris = directory.addStudent("Борис");
        UUID group = groups.addGroup("ОГЭ", boris);
        String id = board("{\"kind\":\"EXCALIDRAW\",\"title\":\"П\",\"studentIds\":[\"%s\"],\"groupIds\":[\"%s\"]}"
                .formatted(anna, group));

        assertThat(mvc.get().uri("/api/boards/" + id + "/preview").with(teacher())).hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson().extractingPath("$.code").isEqualTo("boards.preview-not-found");
        assertThat(mvc.get().uri("/api/teacher/boards").with(teacher())).hasStatusOk().bodyJson()
                .extractingPath("$[?(@.id == '" + id + "')].previewUpdatedAt").asArray().allMatch(Objects::isNull);

        assertThat(putPreview(teacher(), id, "image/png", PNG)).hasStatus(HttpStatus.NO_CONTENT);
        assertReadersSee(id, PNG, teacher(), TestUsers.student(anna), TestUsers.student(boris));

        clock.advance(Duration.ofMinutes(1));
        assertThat(putPreview(TestUsers.student(anna), id, "image/png", ANNA_PNG))
                .as("direct member student replaces preview").hasStatus(HttpStatus.NO_CONTENT);
        assertReadersSee(id, ANNA_PNG, teacher(), TestUsers.student(anna), TestUsers.student(boris));

        clock.advance(Duration.ofMinutes(1));
        assertThat(putPreview(TestUsers.student(boris), id, "image/png", BORIS_PNG))
                .as("group member student replaces preview").hasStatus(HttpStatus.NO_CONTENT);
        assertReadersSee(id, BORIS_PNG, teacher(), TestUsers.student(anna), TestUsers.student(boris));

        assertThat(mvc.get().uri("/api/teacher/boards").with(teacher())).hasStatusOk().bodyJson()
                .extractingPath("$[?(@.id == '" + id + "')].previewUpdatedAt").asArray().hasSize(1)
                .doesNotContainNull();
        assertThat(mvc.get().uri("/api/me/boards").with(TestUsers.student(anna))).hasStatusOk().bodyJson()
                .extractingPath("$[0].previewUpdatedAt").isNotNull();

        assertThat(mvc.delete().uri("/api/teacher/boards/" + id).with(teacher())).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(mvc.get().uri("/api/boards/" + id + "/preview").with(teacher())).hasStatus(HttpStatus.NOT_FOUND)
                .bodyJson().extractingPath("$.code").isEqualTo("boards.board-not-found");
    }

    @Test
    void anotherStudentGetsNotFoundOnReadUploadAndClear() throws UnsupportedEncodingException {
        UUID anna = directory.addStudent("Анна");
        UUID stranger = directory.addStudent("Чужой");
        String id = board("{\"kind\":\"EXCALIDRAW\",\"title\":\"П\",\"studentIds\":[\"%s\"]}".formatted(anna));
        assertThat(putPreview(teacher(), id, "image/png", PNG)).hasStatus(HttpStatus.NO_CONTENT);

        assertThat(mvc.get().uri("/api/boards/" + id + "/preview").with(TestUsers.student(stranger)))
                .hasStatus(HttpStatus.NOT_FOUND);
        assertThat(putPreview(TestUsers.student(stranger), id, "image/png", PNG)).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(deletePreview(TestUsers.student(stranger), id)).hasStatus(HttpStatus.NOT_FOUND);
        assertReadersSee(id, PNG, teacher(), TestUsers.student(anna));
    }

    @Test
    void onlyAPngOfAnExcalidrawBoardWithinTheLimitIsTaken() throws UnsupportedEncodingException {
        String id = board("{\"kind\":\"EXCALIDRAW\",\"title\":\"П\"}");
        String link = board("{\"kind\":\"LINK\",\"title\":\"Л\",\"url\":\"https://miro.com/b\"}");

        assertThat(putPreview(teacher(), id, "image/png", "<svg/>".getBytes(StandardCharsets.US_ASCII)))
                .hasStatus(HttpStatus.UNPROCESSABLE_CONTENT).bodyJson().extractingPath("$.code")
                .isEqualTo("boards.file-type-not-allowed");
        assertThat(putPreview(teacher(), id, "image/jpeg", PNG)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(putPreview(teacher(), id, "image/png", new byte[5 * 1024 * 1024 + 1]))
                .hasStatus(HttpStatus.UNPROCESSABLE_CONTENT).bodyJson().extractingPath("$.code")
                .isEqualTo("boards.file-too-large");
        assertThat(putPreview(teacher(), link, "image/png", PNG)).hasStatus(HttpStatus.CONFLICT)
                .bodyJson().extractingPath("$.code").isEqualTo("boards.no-scene");
        assertThat(putPreview(teacher(), UUID.randomUUID().toString(), "image/png", PNG))
                .hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void replacingAtTheSameClockInstantChangesTheCacheKey() throws UnsupportedEncodingException {
        String id = board("{\"kind\":\"EXCALIDRAW\",\"title\":\"П\"}");
        assertThat(putPreview(teacher(), id, "image/png", PNG)).hasStatus(HttpStatus.NO_CONTENT);
        List<String> before = JsonPath.read(mvc.get().uri("/api/teacher/boards").with(teacher()).exchange()
                .getResponse().getContentAsString(), "$[?(@.id == '" + id + "')].previewUpdatedAt");
        assertThat(putPreview(teacher(), id, "image/png", PNG)).hasStatus(HttpStatus.NO_CONTENT);
        List<String> after = JsonPath.read(mvc.get().uri("/api/teacher/boards").with(teacher()).exchange()
                .getResponse().getContentAsString(), "$[?(@.id == '" + id + "')].previewUpdatedAt");
        assertThat(after).isNotEqualTo(before);
    }

    @Test
    void clearingAnEmptyBoardsPreviewIsAllowedForParticipantsAndIdempotent() throws UnsupportedEncodingException {
        UUID anna = directory.addStudent("Анна");
        UUID boris = directory.addStudent("Борис");
        UUID stranger = directory.addStudent("Чужой");
        UUID group = groups.addGroup("ОГЭ", boris);
        String id = board("{\"kind\":\"EXCALIDRAW\",\"title\":\"П\",\"studentIds\":[\"%s\"],\"groupIds\":[\"%s\"]}"
                .formatted(anna, group));

        assertThat(putPreview(teacher(), id, "image/png", PNG)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(deletePreview(TestUsers.student(stranger), id)).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(deletePreview(TestUsers.student(anna), id)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(mvc.get().uri("/api/boards/" + id + "/preview").with(teacher())).hasStatus(HttpStatus.NOT_FOUND);

        assertThat(putPreview(TestUsers.student(anna), id, "image/png", ANNA_PNG)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(deletePreview(TestUsers.student(boris), id)).hasStatus(HttpStatus.NO_CONTENT);
        assertThat(mvc.get().uri("/api/boards/" + id + "/preview").with(TestUsers.student(anna)))
                .hasStatus(HttpStatus.NOT_FOUND);

        assertThat(putPreview(TestUsers.student(boris), id, "image/png", BORIS_PNG)).hasStatus(HttpStatus.NO_CONTENT);
        for (int attempt = 0; attempt < 2; attempt++) {
            assertThat(deletePreview(teacher(), id)).hasStatus(HttpStatus.NO_CONTENT);
        }
        assertThat(mvc.get().uri("/api/boards/" + id + "/preview").with(teacher())).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(mvc.get().uri("/api/teacher/boards").with(teacher())).hasStatusOk().bodyJson()
                .extractingPath("$[?(@.id == '" + id + "')].previewUpdatedAt").asArray().allMatch(Objects::isNull);

        String link = board("{\"kind\":\"LINK\",\"title\":\"Л\",\"url\":\"https://miro.com/b\"}");
        assertThat(deletePreview(teacher(), link)).hasStatus(HttpStatus.CONFLICT);
        assertThat(deletePreview(teacher(), UUID.randomUUID().toString())).hasStatus(HttpStatus.NOT_FOUND);
    }

    private void assertReadersSee(String id, byte[] expected, RequestPostProcessor... readers) {
        for (RequestPostProcessor reader : readers) {
            MvcTestResult read = mvc.get().uri("/api/boards/" + id + "/preview").with(reader).exchange();
            assertThat(read).hasStatusOk().hasContentType(MediaType.IMAGE_PNG)
                    .hasHeader("X-Content-Type-Options", "nosniff");
            assertThat(read.getResponse().getContentAsByteArray()).isEqualTo(expected);
        }
    }

    private String board(String json) throws UnsupportedEncodingException {
        MvcTestResult created = mvc.post().uri("/api/teacher/boards").with(teacher())
                .contentType(MediaType.APPLICATION_JSON).content(json).exchange();
        return JsonPath.read(created.getResponse().getContentAsString(), "$.id");
    }

    private MvcTestResult putPreview(RequestPostProcessor user, String id, String type, byte[] content) {
        return mvc.put().uri("/api/boards/" + id + "/preview").with(user).contentType(type).content(content)
                .exchange();
    }

    private MvcTestResult deletePreview(RequestPostProcessor user, String id) {
        return mvc.delete().uri("/api/boards/" + id + "/preview").with(user).exchange();
    }

    private RequestPostProcessor teacher() {
        return TestUsers.teacher(directory.teacherId());
    }
}
