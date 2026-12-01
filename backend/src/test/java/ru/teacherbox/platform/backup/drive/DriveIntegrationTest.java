package ru.teacherbox.platform.backup.drive;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import ru.teacherbox.platform.backup.BackupService;
import ru.teacherbox.platform.core.PlatformProperties;
import ru.teacherbox.shared.diagnostics.IntegrationCheck.State;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.error.ConflictException;
import ru.teacherbox.shared.http.GoogleOAuth;
import ru.teacherbox.testing.TestUsers;

/** The teacher's Google Drive for the backups through REST, with the Drive API mocked (ADR-0037). */
@SpringBootTest(properties = "teacherbox.backup.key=" + DriveIntegrationTest.KEY)
@AutoConfigureMockMvc
class DriveIntegrationTest {

    static final String KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
    private static final BackupCipher CIPHER = BackupCipher.of(KEY);

    private static final UUID TEACHER = UUID.randomUUID();
    private static final String URI = "/api/teacher/backups/google";

    @Autowired
    MockMvcTester mvc;

    @Autowired
    BackupService backups;

    @Autowired
    PlatformProperties platform;

    @Autowired
    DriveIntegrationCheck check;

    @MockitoBean
    DriveApi api;

    @BeforeEach
    @AfterEach
    void cleanUp() throws IOException {
        Files.deleteIfExists(platform.dataDir().resolve("google-drive.json"));
        for (BackupService.BackupInfo backup : backups.list()) {
            backups.delete(backup.name());
        }
    }

    @Test
    void theTeacherEntersAClientAndStartsTheAuthorization() {
        assertThat(mvc.get().uri(URI).with(TestUsers.teacher(TEACHER))).hasStatusOk().bodyJson().satisfies(json -> {
            assertThat(json).extractingPath("$.clientConfigured").isEqualTo(false);
            assertThat(json).extractingPath("$.connected").isEqualTo(false);
            assertThat(json).extractingPath("$.callbackPath").isEqualTo(CloudBackupService.CALLBACK_PATH);
        });
        assertThat(mvc.put().uri(URI + "/client").with(TestUsers.teacher(TEACHER))
                .contentType(MediaType.APPLICATION_JSON).content("{\"clientId\":\"id\",\"clientSecret\":\"secret\"}"))
                .hasStatusOk().bodyJson().extractingPath("$.clientId").isEqualTo("id");
        assertThat(mvc.put().uri(URI + "/client").with(TestUsers.teacher(TEACHER))
                .contentType(MediaType.APPLICATION_JSON).content("{\"clientId\":\"\",\"clientSecret\":\"secret\"}"))
                .hasStatus(HttpStatus.BAD_REQUEST);
        when(api.authorizationUrl(eq("id"), anyString(), anyString())).thenReturn("https://consent");

        assertThat(mvc.post().uri(URI + "/authorize").with(TestUsers.teacher(TEACHER))
                .contentType(MediaType.APPLICATION_JSON).content("{\"origin\":\"https://school.example.com\"}"))
                .hasStatusOk().bodyJson().extractingPath("$.url").isEqualTo("https://consent");
        assertThat(mvc.get().uri(CloudBackupService.CALLBACK_PATH + "?state=unknown&code=c"))
                .hasStatus(HttpStatus.FOUND)
                .hasHeader("Location", "/teacher/settings?drive=expired#backups");
    }

    @Test
    void onlyTheTeacherManagesTheDrive() {
        assertThat(mvc.get().uri(URI).with(TestUsers.student(UUID.randomUUID()))).hasStatus(HttpStatus.FORBIDDEN);
        assertThat(mvc.get().uri(URI).with(TestUsers.admin(UUID.randomUUID()))).hasStatus(HttpStatus.FORBIDDEN);
        assertThat(mvc.get().uri(URI + "/files")).hasStatus(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void cloudBackupOperationsAreRestrictedToTheAdministrator() {
        String adminUri = "/api/admin/backups/google";
        for (String path : List.of(adminUri, adminUri + "/files")) {
            assertThat(mvc.get().uri(path).with(TestUsers.teacher(TEACHER))).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(mvc.get().uri(path).with(TestUsers.student(UUID.randomUUID()))).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(mvc.get().uri(path)).hasStatus(HttpStatus.UNAUTHORIZED);
        }
        for (String path : List.of(adminUri + "/uploads/name", adminUri + "/files/id/download")) {
            assertThat(mvc.post().uri(path).with(TestUsers.teacher(TEACHER))).hasStatus(HttpStatus.FORBIDDEN);
            assertThat(mvc.post().uri(path).with(TestUsers.student(UUID.randomUUID()))).hasStatus(HttpStatus.FORBIDDEN);
        }
    }

    @Test
    void withoutTheDriveNothingIsSentOrListed() {
        String name = backups.create().name();

        assertThat(mvc.post().uri(URI + "/uploads/" + name).with(TestUsers.teacher(TEACHER)))
                .hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
                .bodyJson().extractingPath("$.code").isEqualTo("backup.google-not-connected");
        assertThat(mvc.get().uri(URI + "/files").with(TestUsers.teacher(TEACHER)))
                .hasStatus(HttpStatus.UNPROCESSABLE_CONTENT);
        assertThat(check.check()).singleElement().extracting(status -> status.state()).isEqualTo(State.NOT_CONFIGURED);
    }

    @Test
    void aNewBackupGoesToTheDriveEncryptedAndComesBackToAnEmptyStore() throws IOException {
        connect();
        when(api.refresh(any(), eq("refresh"))).thenReturn(new GoogleOAuth.Tokens("access", 3600, null));
        FakeDrive cloud = new FakeDrive(api, "folder-1", java.time.Instant::now);
        Path textbook = platform.dataDir().resolve("files/textbooks/drive-test.pdf");
        Files.createDirectories(textbook.getParent());
        Files.writeString(textbook, "pages of the textbook");

        String name = mvc.post().uri("/api/teacher/backups").with(TestUsers.teacher(TEACHER)).exchange()
                .getResponse().getContentAsString().replaceAll(".*\"name\":\"([^\"]+)\".*", "$1");

        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(mvc.get().uri(URI).with(TestUsers.teacher(TEACHER))).bodyJson()
                        .extractingPath("$.lastUploadName").isEqualTo(name));
        assertThat(cloud.names("folder-1")).containsExactly(name + ".enc");
        assertThat(cloud.names(FakeDrive.BLOBS_ID)).isNotEmpty().allMatch(blob -> blob.endsWith("." + CIPHER.id()));
        assertThat(cloud.decrypted("folder-1", name + ".enc", CIPHER)).isEqualTo(Files.readAllBytes(backups.file(name)));

        // the second upload of the same copy sends only the archive
        int blobs = cloud.names(FakeDrive.BLOBS_ID).size();
        assertThat(mvc.post().uri(URI + "/uploads/" + name).with(TestUsers.teacher(TEACHER)))
                .hasStatus(HttpStatus.ACCEPTED);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                verify(api, times(blobs + 2)).upload(eq("access"), any(), any()));

        // a new server: no copies, no blobs; the same key
        backups.delete(name);
        Files.delete(textbook);
        assertThat(platform.dataDir().resolve("backups/blobs")).isEmptyDirectory();
        String id = cloud.list("folder-1").getFirst().id();
        assertThat(mvc.get().uri(URI + "/files").with(TestUsers.teacher(TEACHER))).hasStatusOk().bodyJson()
                .extractingPath("$[0].name").isEqualTo(name);
        assertThat(mvc.post().uri(URI + "/files/" + id + "/download").with(TestUsers.teacher(TEACHER)))
                .hasStatus(HttpStatus.ACCEPTED).bodyJson().extractingPath("$.name").isEqualTo(name);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(backups.list()).extracting(BackupService.BackupInfo::name).contains(name));

        backups.requireIntact(name);
        assertThat(backups.info(name).broken()).isFalse();
        try (java.util.stream.Stream<Path> stored = Files.list(platform.dataDir().resolve("backups/blobs"))) {
            assertThat(stored.map(DriveIntegrationTest::read)).contains("pages of the textbook");
        }
    }

    @Test
    void theAdministratorTransfersCopiesBetweenTheDriveAndTheServer() throws IOException {
        String adminUri = "/api/admin/backups/google";
        connect();
        assertThat(mvc.get().uri(adminUri).with(TestUsers.admin(TEACHER))).hasStatusOk().bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.account").isNull();
                    assertThat(json).extractingPath("$.clientId").isNull();
                    assertThat(json).extractingPath("$.lastError").isNull();
                    assertThat(json).extractingPath("$.connected").isEqualTo(true);
                });
        when(api.refresh(any(), eq("refresh"))).thenReturn(new GoogleOAuth.Tokens("access", 3600, null));
        FakeDrive cloud = new FakeDrive(api, "folder-1", java.time.Instant::now);

        String name = mvc.post().uri("/api/admin/backups").with(TestUsers.admin(TEACHER)).exchange()
                .getResponse().getContentAsString().replaceAll(".*\"name\":\"([^\"]+)\".*", "$1");

        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(mvc.get().uri(adminUri).with(TestUsers.admin(TEACHER))).bodyJson()
                        .extractingPath("$.lastUploadName").isEqualTo(name));
        backups.delete(name);
        String id = cloud.list("folder-1").getFirst().id();

        assertThat(mvc.get().uri(adminUri + "/files").with(TestUsers.admin(TEACHER))).hasStatusOk().bodyJson()
                .extractingPath("$[0].name").isEqualTo(name);
        assertThat(mvc.post().uri(adminUri + "/files/" + id + "/download").with(TestUsers.admin(TEACHER)))
                .hasStatus(HttpStatus.ACCEPTED).bodyJson().extractingPath("$.name").isEqualTo(name);
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(backups.list()).extracting(BackupService.BackupInfo::name).contains(name));
        assertThat(mvc.post().uri(adminUri + "/uploads/" + name).with(TestUsers.admin(TEACHER)))
                .hasStatus(HttpStatus.ACCEPTED);
        // the upload has read the backup: on Windows an open file cannot be deleted by the clean-up
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() ->
                assertThat(mvc.get().uri(adminUri).with(TestUsers.admin(TEACHER))).bodyJson()
                        .extractingPath("$.running").isNull());
    }

    @Test
    void theAdministratorSeesWhetherTheDriveAnswers() {
        connect();
        when(api.refresh(any(), eq("refresh"))).thenReturn(new GoogleOAuth.Tokens("access", 3600, null));
        when(api.account("access")).thenReturn("teacher@example.com").thenThrow(new DriveException("offline"));

        assertThat(check.check()).singleElement().satisfies(status -> {
            assertThat(status.state()).isEqualTo(State.OK);
            assertThat(status.detail()).doesNotContain("teacher@example.com");
        });
        assertThat(check.check()).singleElement().extracting(status -> status.state()).isEqualTo(State.FAILED);
    }

    @Test
    void theTeacherDisconnects() {
        connect();

        assertThat(mvc.delete().uri(URI).with(TestUsers.teacher(TEACHER))).hasStatus(HttpStatus.NO_CONTENT);
        verify(api).revoke("refresh");
        assertThat(mvc.get().uri(URI).with(TestUsers.teacher(TEACHER))).bodyJson()
                .extractingPath("$.connected").isEqualTo(false);
    }

    @Test
    void onlyABackupOfThePortalIsTakenFromElsewhere() throws IOException {
        String name = backups.create().name();
        Path archive = backups.file(name);

        assertThatThrownBy(() -> backups.adopt(name, partial -> { }, (hash, partial) -> { })).isInstanceOf(ConflictException.class);
        assertThatThrownBy(() -> backups.adopt("notes.zip", partial -> { }, (hash, partial) -> { })).isInstanceOf(BusinessRuleException.class);
        String other = "teacherbox-20200101-000000-000.zip";
        assertThatThrownBy(() -> backups.adopt(other, partial -> write(partial, "not a zip"), (hash, partial) -> { }))
                .isInstanceOf(BusinessRuleException.class);
        assertThat(platform.dataDir().resolve("backups").resolve(other + ".part")).doesNotExist();

        assertThat(backups.adopt(other, partial -> copy(archive, partial), (hash, partial) -> { }).name()).isEqualTo(other);
        assertThat(backups.list()).extracting(BackupService.BackupInfo::name).contains(name, other);
    }

    private void connect() {
        new DriveConnectionStore(platform.dataDir().resolve("google-drive.json"),
                tools.jackson.databind.json.JsonMapper.builder().build())
                .update(connection -> connection.withClient("id", "secret")
                        .connected("refresh", "folder-1", "teacher@example.com", java.time.Instant.now()));
    }

    private static void write(Path file, String content) {
        try {
            Files.writeString(file, content);
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    private static String read(Path file) {
        try {
            return Files.readString(file, java.nio.charset.StandardCharsets.ISO_8859_1);
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    private static void copy(Path from, Path to) {
        try {
            Files.copy(from, to, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }
}
