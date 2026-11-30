package ru.teacherbox.platform.backup.drive;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import ru.teacherbox.platform.backup.BackupCreated;
import ru.teacherbox.platform.backup.BackupFailures;
import ru.teacherbox.platform.backup.BackupKind;
import ru.teacherbox.platform.backup.BackupProperties;
import ru.teacherbox.platform.backup.BackupService.BackupInfo;
import ru.teacherbox.platform.backup.BackupService;
import ru.teacherbox.platform.backup.drive.CloudBackupService.AuthorizationResult;
import ru.teacherbox.platform.backup.drive.CloudBackupService.CloudBackup;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.error.ConflictException;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.http.GoogleOAuth;
import ru.teacherbox.shared.portal.Portal;
import ru.teacherbox.testing.MutableClock;
import tools.jackson.databind.json.JsonMapper;

/** The Drive connection, uploads with rotation and taking copies back, against a mocked Drive API. */
class CloudBackupServiceTest {

    private static final String B1 = "teacherbox-20261010-033000-000.zip";
    private static final String B2 = "teacherbox-20261011-033000-000.zip";
    private static final String B3 = "teacherbox-20261012-033000-000.zip";
    private static final String KEY = Base64.getEncoder().encodeToString("0123456789abcdef0123456789abcdef".getBytes());
    private static final BackupCipher CIPHER = BackupCipher.of(KEY);
    private static final String H_A = sha256("a");
    private static final String H_B = sha256("b");
    private static final String H_C = sha256("c");

    @TempDir
    Path dir;

    private final DriveApi api = mock(DriveApi.class);
    private final BackupService backups = mock(BackupService.class);
    private final Portal portal = mock(Portal.class);
    private final BackupFailures failures = mock(BackupFailures.class);
    private final MutableClock clock = new MutableClock(Instant.parse("2026-10-12T10:00:00Z"));
    private DriveConnectionStore store;
    private CloudBackupService drive;

    @BeforeEach
    void setUp() {
        store = new DriveConnectionStore(dir.resolve("google-drive.json"), JsonMapper.builder().build());
        drive = service(google());
        when(portal.name()).thenReturn("Школа");
        when(portal.link(anyString())).thenReturn(Optional.empty());
        when(api.authorizationUrl(anyString(), anyString(), anyString()))
                .thenAnswer(call -> "https://consent?state=" + call.getArgument(2));
        when(api.refresh(any(), anyString())).thenReturn(new GoogleOAuth.Tokens("access", 3600, null));
        when(backups.info(anyString())).thenAnswer(call -> info(call.getArgument(0)));
    }

    @Test
    void theTeacherEntersAClientAndConnects() {
        assertThat(drive.status().clientConfigured()).isFalse();
        assertThatThrownBy(() -> drive.authorize("https://school")).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("client id");
        assertThatThrownBy(() -> drive.saveClient(" ", "s")).isInstanceOf(BusinessRuleException.class);

        drive.saveClient(" id ", " secret ");
        String state = state(drive.authorize("https://school.example.com:8443/teacher/settings"));
        when(api.exchangeCode(new GoogleOAuth.Client("id", "secret"), "code",
                "https://school.example.com:8443" + CloudBackupService.CALLBACK_PATH))
                .thenReturn(new GoogleOAuth.Tokens("access", 3600, "refresh"));
        when(api.createFolder("access", "Школа")).thenReturn("folder-1");
        when(api.account("access")).thenReturn("teacher@example.com");

        assertThat(drive.complete(state, "code", null)).isEqualTo(AuthorizationResult.CONNECTED);
        assertThat(drive.complete(state, "code", null)).as("a state works once").isEqualTo(AuthorizationResult.EXPIRED);
        var status = drive.status();
        assertThat(status.connected()).isTrue();
        assertThat(status.account()).isEqualTo("teacher@example.com");
        assertThat(status.clientId()).isEqualTo("id");
        assertThat(status.connectedAt()).isEqualTo(clock.instant());
        assertThat(store.load().folderId()).isEqualTo("folder-1");
    }

    @Test
    void reconnectingReusesTheFolder() {
        store.update(connection -> connection.withClient("id", "secret").withFolder("folder-1"));
        when(portal.link(CloudBackupService.CALLBACK_PATH)).thenReturn(Optional.of("https://portal/cb"));
        String state = state(drive.authorize("ignored"));
        when(api.exchangeCode(any(), eq("code"), eq("https://portal/cb")))
                .thenReturn(new GoogleOAuth.Tokens("access", 3600, "refresh"));
        when(api.folderExists("access", "folder-1")).thenReturn(true);
        when(api.account("access")).thenReturn("");

        assertThat(drive.complete(state, "code", null)).isEqualTo(AuthorizationResult.CONNECTED);
        verify(api, never()).createFolder(anyString(), anyString());
        assertThat(drive.status().account()).isNull();
    }

    @Test
    void anAuthorizationCanBeDeclinedExpiredOrFail() {
        drive.saveClient("id", "secret");
        assertThat(drive.complete(null, "code", null)).isEqualTo(AuthorizationResult.EXPIRED);
        assertThat(drive.complete("unknown", "code", null)).isEqualTo(AuthorizationResult.EXPIRED);
        assertThat(drive.complete(state(drive.authorize("https://school")), null, "access_denied"))
                .isEqualTo(AuthorizationResult.DENIED);

        String old = state(drive.authorize("https://school"));
        clock.advance(Duration.ofMinutes(11));
        assertThat(drive.complete(old, "code", null)).isEqualTo(AuthorizationResult.EXPIRED);

        when(api.exchangeCode(any(), anyString(), anyString())).thenReturn(new GoogleOAuth.Tokens("access", 3600, null));
        assertThat(drive.complete(state(drive.authorize("https://school")), "code", null))
                .isEqualTo(AuthorizationResult.FAILED);
        assertThat(drive.status().lastError()).contains("refresh token");
        assertThat(drive.status().connected()).isFalse();

        assertThatThrownBy(() -> drive.authorize("ftp://school")).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> drive.authorize("not an address")).isInstanceOf(BusinessRuleException.class);
        assertThatThrownBy(() -> drive.authorize("https:")).isInstanceOf(BusinessRuleException.class);
    }

    @Test
    void aBackupGoesToTheDriveEncryptedWithOnlyTheFilesTheDriveLacks() throws IOException {
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        archive(B3, "dump of B3", "a", "b");
        cloud.putEncrypted(FakeDrive.BLOBS_ID, H_A + "." + CIPHER.id(), "a".getBytes(), CIPHER);
        when(backups.list()).thenReturn(List.of(info(B3)));

        drive.on(new BackupCreated(info(B3), BackupKind.SCHEDULED));

        assertThat(cloud.names("folder-1")).containsExactly(B3 + ".enc");
        assertThat(cloud.decrypted("folder-1", B3 + ".enc", CIPHER)).asString().isEqualTo("dump of B3");
        assertThat(cloud.names(FakeDrive.BLOBS_ID)).containsExactlyInAnyOrder(H_A + "." + CIPHER.id(),
                H_B + "." + CIPHER.id());
        assertThat(cloud.decrypted(FakeDrive.BLOBS_ID, H_B + "." + CIPHER.id(), CIPHER)).asString().isEqualTo("b");
        verify(api, times(1)).upload(eq("access"), eq(FakeDrive.BLOBS_ID), any());
        assertThat(drive.status().lastUploadName()).isEqualTo(B3);
        assertThat(drive.status().lastUploadAt()).isEqualTo(clock.instant());
        assertThat(drive.status().running()).isNull();
    }

    @Test
    void oldCopiesAndTheFilesNoKeptCopyListsAreDeleted() throws IOException {
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        archive(B3, "dump", "a");
        archive(B2, "dump", "b");
        when(backups.list()).thenReturn(List.of(info(B3), info(B2)));
        cloud.put("folder-1", B2 + ".enc", new byte[1], clock.instant().minus(Duration.ofDays(13)));
        String b1 = cloud.put("folder-1", B1 + ".enc", new byte[1], clock.instant().minus(Duration.ofDays(15)));
        cloud.put("folder-1", "notes.zip", new byte[1], clock.instant().minus(Duration.ofDays(30)));
        cloud.put(FakeDrive.BLOBS_ID, H_B + "." + CIPHER.id(), new byte[1], clock.instant());
        cloud.put(FakeDrive.BLOBS_ID, H_C + "." + CIPHER.id(), new byte[1], clock.instant());
        cloud.put(FakeDrive.BLOBS_ID, H_B + ".0000000000000000", new byte[1], clock.instant());

        drive.on(new BackupCreated(info(B3), BackupKind.SCHEDULED));

        assertThat(cloud.file(b1)).isNull();
        assertThat(cloud.names("folder-1")).containsExactly(B3 + ".enc", B2 + ".enc", "notes.zip");
        assertThat(cloud.names(FakeDrive.BLOBS_ID)).containsExactlyInAnyOrder(H_A + "." + CIPHER.id(),
                H_B + "." + CIPHER.id());
    }

    @Test
    void filesStayWhileAKeptCopyIsNotOnTheServer() throws IOException {
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        archive(B3, "dump", "a");
        when(backups.list()).thenReturn(List.of(info(B3)));
        cloud.put("folder-1", B2 + ".enc", new byte[1], clock.instant());
        cloud.put(FakeDrive.BLOBS_ID, H_C + "." + CIPHER.id(), new byte[1], clock.instant());

        drive.requestUpload(B3);

        assertThat(cloud.names(FakeDrive.BLOBS_ID)).contains(H_C + "." + CIPHER.id());
    }

    @Test
    void theDriveKeepsOnlyTheNewestCopies() throws IOException {
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        archive(B3, "dump");
        String b1 = cloud.put("folder-1", B1 + ".enc", new byte[1], clock.instant().minus(Duration.ofDays(2)));
        cloud.put("folder-1", B2 + ".enc", new byte[1], clock.instant().minus(Duration.ofDays(1)));
        cloud.put("folder-1", "teacherbox-20261008-033000-000.zip.enc", new byte[1], null);

        drive.on(new BackupCreated(info(B3), BackupKind.SCHEDULED));

        assertThat(cloud.file(b1)).isNull();
        assertThat(cloud.names("folder-1")).containsExactly(B3 + ".enc", B2 + ".enc",
                "teacherbox-20261008-033000-000.zip.enc");
    }

    @Test
    void lessThanOneCopyKeepsOne() throws IOException {
        drive = service(google(0));
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        archive(B3, "dump");
        cloud.put("folder-1", B2 + ".enc", new byte[1], clock.instant().minus(Duration.ofDays(1)));

        drive.on(new BackupCreated(info(B3), BackupKind.MANUAL));

        assertThat(cloud.names("folder-1")).containsExactly(B3 + ".enc");
    }

    @Test
    void backupsBeforeARestoreOrAResetAndBackupsWithoutTheDriveStayOnTheServer() {
        drive.on(new BackupCreated(info(B1), BackupKind.MANUAL));
        connect();
        drive.on(new BackupCreated(info(B1), BackupKind.BEFORE_RESTORE));
        drive.on(new BackupCreated(info(B1), BackupKind.BEFORE_RESET));

        verify(api, never()).upload(anyString(), anyString(), any());
    }

    @Test
    void withoutTheKeyNothingLeavesTheServer() throws IOException {
        drive = new CloudBackupService(api, store, backups, () -> properties(google()), portal, clock, failures,
                Runnable::run, " ");
        connect();

        assertThatThrownBy(() -> drive.requestUpload(B1)).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.code()).isEqualTo("backup.no-key"));
        assertThatThrownBy(() -> drive.requestDownload("1")).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.code()).isEqualTo("backup.no-key"));
        drive.on(new BackupCreated(info(B1), BackupKind.SCHEDULED));

        verify(failures).uploadFailed(B1);
        assertThat(drive.status().lastError()).contains("TEACHERBOX_BACKUP_KEY");
        verify(api, never()).upload(anyString(), anyString(), any());
    }

    @Test
    void aKeyOfAnotherFormatStopsThePortal() {
        assertThatThrownBy(() -> new CloudBackupService(api, store, backups, () -> properties(google()), portal, clock,
                failures, Runnable::run, "c2hvcnQ=")).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("TEACHERBOX_BACKUP_KEY");
    }

    @Test
    void aDeletedFolderIsMadeAgainAndAFailedUploadIsShown() throws IOException {
        connect();
        when(backups.file(B1)).thenReturn(Files.writeString(dir.resolve(B1), "zip"));
        when(api.folderExists("access", "folder-1")).thenReturn(false);
        when(api.createFolder("access", "Школа")).thenReturn("folder-2");
        when(api.upload(eq("access"), eq("folder-2"), any())).thenThrow(new DriveException("quota exceeded"));

        drive.requestUpload(B1);

        assertThat(store.load().folderId()).isEqualTo("folder-2");
        assertThat(drive.status().lastError()).isEqualTo("quota exceeded");
        assertThat(drive.status().connected()).isTrue();
        verify(failures, never()).uploadFailed(anyString());
    }

    @Test
    void aRejectedTokenIsRefreshedOnceThenTheDriveIsDisconnected() throws IOException {
        connect();
        when(backups.file(B1)).thenReturn(Files.writeString(dir.resolve(B1), "zip"));
        when(api.folderExists("access", "folder-1")).thenThrow(new DriveAuthException("401")).thenReturn(true);
        when(api.list("access", "folder-1")).thenReturn(List.of());

        drive.requestUpload(B1);
        verify(api).upload(eq("access"), eq("folder-1"), any());

        when(api.refresh(any(), anyString())).thenThrow(new DriveAuthException("invalid_grant"));
        clock.advance(Duration.ofHours(2));
        drive.requestUpload(B1);

        assertThat(drive.status().connected()).isFalse();
        assertThat(drive.status().lastError()).isEqualTo("invalid_grant");
        assertThatThrownBy(() -> drive.requestUpload(B1)).isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("not connected");
    }

    @Test
    void anUnknownBackupIsNotUploaded() {
        connect();
        when(backups.info("missing.zip")).thenThrow(new NotFoundException("backup.not-found", "Backup not found"));

        assertThatThrownBy(() -> drive.requestUpload("missing.zip")).isInstanceOf(NotFoundException.class);
    }

    @Test
    void aBrokenBackupIsNotUploaded() {
        connect();
        when(backups.info(B1)).thenReturn(new BackupInfo(B1, 3, clock.instant(), BackupKind.MANUAL, null, true));

        assertThatThrownBy(() -> drive.requestUpload(B1)).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.code()).isEqualTo("backup.damaged"));
        verify(api, never()).upload(anyString(), anyString(), any());
    }

    @Test
    void aBackupGoneBeforeItsUploadIsShownAsAnError() {
        connect();
        when(api.folderExists("access", "folder-1")).thenReturn(true);
        when(backups.blobs(B1)).thenThrow(new NotFoundException("backup.not-found", "Backup not found"));

        drive.upload(B1, false);

        assertThat(drive.status().lastError()).isEqualTo("Backup not found");
        verify(failures, never()).uploadFailed(anyString());
    }

    @Test
    void anUnreadableBackupIsShownAsAnError() throws IOException {
        connect();
        when(api.folderExists("access", "folder-1")).thenReturn(true);
        when(backups.file(B1)).thenReturn(dir.resolve("missing.zip"));

        drive.upload(B1, false);

        assertThat(drive.status().lastError()).contains("could not be prepared");
    }

    @Test
    void aFailedUploadOfANewBackupNotifiesTheTeacher() throws IOException {
        connect();
        when(backups.file(B1)).thenReturn(Files.writeString(dir.resolve(B1), "zip"));
        when(api.folderExists("access", "folder-1")).thenReturn(true);
        when(api.upload(eq("access"), eq("folder-1"), any())).thenThrow(new DriveException("quota exceeded"));

        drive.on(new BackupCreated(info(B1), BackupKind.SCHEDULED));

        verify(failures).uploadFailed(B1);
        assertThat(drive.status().lastError()).isEqualTo("quota exceeded");
    }

    @Test
    void listsTheBackupsInTheDriveAndBringsOneToTheServerWithTheFilesItLacks() throws IOException {
        assertThatThrownBy(() -> drive.list()).isInstanceOf(BusinessRuleException.class);
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        String b2 = cloud.putEncrypted("folder-1", B2 + ".enc", "dump of B2".getBytes(), CIPHER);
        cloud.put("folder-1", "notes.zip", new byte[1], clock.instant());
        String b1 = cloud.put("folder-1", B1 + ".enc", new byte[1], clock.instant());
        cloud.putEncrypted(FakeDrive.BLOBS_ID, H_A + "." + CIPHER.id(), "a".getBytes(), CIPHER);
        when(backups.list()).thenReturn(List.of(info(B1)));
        Path archive = dir.resolve(B2 + ".part");
        Path blob = dir.resolve(H_A + ".part");
        doAnswer(call -> {
            call.<Consumer<Path>>getArgument(1).accept(archive);
            call.<BiConsumer<String, Path>>getArgument(2).accept(H_A, blob);
            call.<BiConsumer<String, Path>>getArgument(2).accept(H_B, dir.resolve(H_B));
            return info(B2);
        }).when(backups).adopt(eq(B2), any(), any());

        assertThat(drive.list()).extracting(CloudBackup::name).containsExactly(B2, B1);
        assertThatThrownBy(() -> drive.requestDownload("x")).isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> drive.requestDownload(b1)).isInstanceOf(ConflictException.class);
        assertThat(drive.requestDownload(b2).name()).isEqualTo(B2);

        assertThat(archive).hasContent("dump of B2");
        assertThat(blob).hasContent("a");
        assertThat(drive.status().lastError()).contains("no file " + H_B);
    }

    @Test
    void aCopyOfAnotherKeyIsRefused() throws IOException {
        connect();
        FakeDrive cloud = new FakeDrive(api, "folder-1", clock::instant);
        BackupCipher other = BackupCipher.of(Base64.getEncoder().encodeToString(new byte[32]));
        String b2 = cloud.putEncrypted("folder-1", B2 + ".enc", "dump".getBytes(), other);
        doAnswer(call -> {
            call.<Consumer<Path>>getArgument(1).accept(dir.resolve(B2 + ".part"));
            return info(B2);
        }).when(backups).adopt(eq(B2), any(), any());

        drive.requestDownload(b2);

        assertThat(drive.status().lastError()).isEqualTo("The copy was encrypted with another backup key");
    }

    @Test
    void aFailedDownloadIsShown() {
        connect();
        when(api.list("access", "folder-1")).thenReturn(List.of(cloud("2", B2 + ".enc")));
        when(api.folderExists("access", "folder-1")).thenReturn(true);
        doThrow(new BusinessRuleException("backup.damaged", "The file is not a backup of the portal"))
                .when(backups).adopt(eq(B2), any(), any());

        drive.requestDownload("2");

        assertThat(drive.status().lastError()).isEqualTo("The file is not a backup of the portal");
    }

    @Test
    void withoutAFolderThereIsNothingInTheDrive() {
        store.update(connection -> connection.withClient("id", "secret")
                .connected("refresh", "folder-1", "", clock.instant()));
        store.update(connection -> new DriveConnection(connection.clientId(), connection.clientSecret(),
                connection.refreshToken(), null, null, null, null, null, null));

        assertThat(drive.list()).isEmpty();
    }

    @Test
    void disconnectingRevokesTheTokenAndKeepsTheFolder() {
        drive.disconnect();
        verify(api, never()).revoke(anyString());
        connect();
        doThrow(new DriveException("offline")).when(api).revoke("refresh");

        drive.disconnect();

        assertThat(drive.status().connected()).isFalse();
        assertThat(store.load().folderId()).isEqualTo("folder-1");
        assertThat(store.load().clientId()).isEqualTo("id");
    }

    @Test
    void checksTheConnectionForTheAdministrator() {
        assertThat(drive.checkConnection()).isFalse();
        connect();
        when(api.account("access")).thenReturn("teacher@example.com");

        assertThat(drive.checkConnection()).isTrue();
        when(api.account("access")).thenThrow(new DriveException("offline"));
        assertThatThrownBy(() -> drive.checkConnection()).isInstanceOf(DriveException.class);
    }

    @Test
    void closingStopsTheBackgroundWork() {
        ExecutorService executor = mock(ExecutorService.class);
        new CloudBackupService(api, store, backups, () -> properties(google()), portal, clock, failures, executor, null)
                .close();
        drive.close();

        verify(executor).shutdownNow();
    }

    @Test
    void aLongErrorIsShortened() {
        assertThat(DriveConnection.none().failed("x".repeat(2000)).lastError()).hasSize(DriveConnection.MAX_ERROR);
    }

    private void connect() {
        store.update(connection -> connection.withClient("id", "secret")
                .connected("refresh", "folder-1", "teacher@example.com", clock.instant()));
    }

    private CloudBackupService service(BackupProperties.Google google) {
        return new CloudBackupService(api, store, backups, () -> properties(google), portal, clock, failures, Runnable::run,
                KEY);
    }

    /** A server copy: its dump and the blobs of the given contents. */
    private void archive(String name, String dump, String... blobs) throws IOException {
        when(backups.file(name)).thenReturn(Files.writeString(dir.resolve(name), dump));
        Set<String> hashes = new LinkedHashSet<>();
        for (String content : blobs) {
            String hash = sha256(content);
            hashes.add(hash);
            when(backups.openBlob(hash)).thenAnswer(call -> new ByteArrayInputStream(content.getBytes()));
        }
        when(backups.blobs(name)).thenReturn(hashes);
    }

    private static String sha256(String content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content.getBytes()));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static BackupProperties properties(BackupProperties.Google google) {
        return new BackupProperties("-", 14, false, google, null);
    }

    private static BackupProperties.Google google() {
        return google(3);
    }

    private static BackupProperties.Google google(int keep) {
        return new BackupProperties.Google(null, "https://consent", "https://oauth",
                "https://api", "https://upload", keep);
    }

    private static String state(String url) {
        return url.substring(url.indexOf("state=") + "state=".length());
    }

    private static DriveApi.DriveFile cloud(String id, String name) {
        return new DriveApi.DriveFile(id, name, 3, null);
    }

    /** A file uploaded the given number of days ago. */
    private DriveApi.DriveFile cloud(String id, String name, int daysAgo) {
        return new DriveApi.DriveFile(id, name, 3, clock.instant().minus(Duration.ofDays(daysAgo)));
    }

    private static BackupInfo info(String name) {
        return new BackupInfo(name, 3, Instant.parse("2026-10-12T00:30:00Z"), BackupKind.SCHEDULED, "0.12.0", false);
    }
}
