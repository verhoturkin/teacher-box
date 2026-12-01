package ru.teacherbox.platform.backup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.ResultSet;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.simple.JdbcClient;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.security.PasswordConfirmation;
import ru.teacherbox.shared.time.InstanceTimeZone;

/** Checksums and the trial restore (ADR-0075 §3): a damaged copy is marked, refused and reported. */
@SpringBootTest
class BackupCheckTest {

    private static final byte[] TEXTBOOK = "учебник".getBytes(StandardCharsets.UTF_8);
    private static final byte[] PICTURE = {(byte) 0x89, 'P', 'N', 'G', 0, 1, 2};

    @Autowired
    JdbcClient jdbc;

    @TempDir
    Path dataDir;

    private final List<Object> published = new ArrayList<>();
    private BackupService backups;

    @BeforeEach
    void setUp() throws IOException {
        backups = service(jdbc);
        write("textbooks/a/book.pdf", TEXTBOOK);
        write("boards/b/img.png", PICTURE);
    }

    @Test
    void aGoodCopyPassesAndLeavesNoCheckFiles() {
        String name = backups.create().name();

        assertThat(backups.info(name).broken()).isFalse();
        assertThat(dataDir.resolve("backups/.check")).doesNotExist();
        backups.requireIntact(name);
        assertThat(published).noneMatch(BackupBroken.class::isInstance);
    }

    @Test
    void aDamagedDumpMarksTheCopyAndIsRefused() throws IOException {
        String name = backups.create().name();
        replaceDump(backups.file(name), "-- not the dump");

        assertDamaged(() -> backups.requireIntact(name), name);
        assertDamaged(() -> restores().request(name, UUID.randomUUID(), "secret"), name);
        assertThat(blobs()).as("the blobs are fine and stay").containsExactlyInAnyOrder(hash(TEXTBOOK), hash(PICTURE));
    }

    @Test
    void aDamagedBlobIsDeletedAndStoredAgainByTheNextBackup() throws IOException {
        String broken = backups.create().name();
        Files.write(blob(hash(TEXTBOOK)), "порча".getBytes(StandardCharsets.UTF_8));

        assertDamaged(() -> backups.requireIntact(broken), broken);
        assertThat(blobs()).containsExactly(hash(PICTURE));

        String next = backups.create().name();
        assertThat(blob(hash(TEXTBOOK))).hasBinaryContent(TEXTBOOK);
        backups.requireIntact(next);

        backups.delete(next);
        assertThat(blobs()).as("the broken copy still lists its blobs").hasSize(2);
        backups.delete(broken);
        assertThat(dataDir.resolve("backups").resolve(broken + ".broken")).doesNotExist();
        assertThat(blobs()).isEmpty();
    }

    @Test
    void aBackupChecksTheBlobsOfItsNewFiles() throws IOException {
        backups.create();
        Files.write(blob(hash(TEXTBOOK)), "порча!!!!".getBytes(StandardCharsets.UTF_8));
        write("homework/c/copy.pdf", TEXTBOOK);

        assertThatThrownBy(backups::create).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.code()).isEqualTo("backup.damaged"));
        assertThat(backups.list().getFirst().broken()).isTrue();
    }

    @Test
    void aBackupTrustsTheBlobsOfTheLastCopyAndARestoreChecksThem() throws IOException {
        backups.create();
        byte[] damaged = PICTURE.clone();
        damaged[0] = 0;
        Files.write(blob(hash(PICTURE)), damaged);

        String name = backups.create().name();
        assertThat(backups.info(name).broken()).as("the old blob is not read again").isFalse();

        assertDamaged(() -> backups.requireIntact(name), name);
    }

    @Test
    void aMissingBlobMarksTheCopy() throws IOException {
        String name = backups.create().name();
        Files.delete(blob(hash(PICTURE)));

        assertDamaged(() -> backups.requireIntact(name), name);
    }

    @Test
    void aDumpThatDoesNotRunMarksTheNewCopy() throws java.sql.SQLException {
        JdbcClient script = mock(JdbcClient.class, RETURNS_DEEP_STUBS);
        ResultSet row = mock(ResultSet.class);
        when(row.getString(1)).thenReturn("CREATE TABLE BROKEN(;");
        JdbcClient.StatementSpec dump = script.sql("SCRIPT");
        doAnswer(call -> {
            call.getArgument(0, RowCallbackHandler.class).processRow(row);
            return null;
        }).when(dump).query(any(RowCallbackHandler.class));
        BackupService failing = service(script);

        assertThatThrownBy(failing::create).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.code()).isEqualTo("backup.damaged"));

        BackupService.BackupInfo info = failing.list().getFirst();
        assertThat(info.broken()).isTrue();
        assertThat(published).contains(new BackupBroken(info.name()));
        assertThat(published).noneMatch(BackupCreated.class::isInstance);
        assertThat(dataDir.resolve("backups/.check")).doesNotExist();
        assertDamaged(() -> failing.requireIntact(info.name()), info.name());
    }

    private void assertDamaged(ThrowingCallable call, String name) {
        assertThatThrownBy(call).isInstanceOfSatisfying(BusinessRuleException.class,
                e -> assertThat(e.code()).isEqualTo("backup.damaged"));
        assertThat(backups.info(name).broken()).isTrue();
        assertThat(published).contains(new BackupBroken(name));
    }

    private BackupService service(JdbcClient client) {
        return new BackupService(client, dataDir,
                () -> new BackupProperties("-", 3, false, new BackupProperties.Google(null, "a", "o", "p", "u", 3), null),
                new InstanceTimeZone(ZoneOffset.UTC), null, Clock.systemUTC(), List::of, published::add,
                directory -> Long.MAX_VALUE);
    }

    @SuppressWarnings("unchecked")
    private RestoreService restores() {
        ObjectProvider<PasswordConfirmation> passwords = mock(ObjectProvider.class);
        when(passwords.getIfAvailable()).thenReturn((user, password) -> true);
        return new RestoreService(backups, dataDir, passwords, mock(Restarter.class), false, Instant.now());
    }

    /** The same archive with another {@code database.sql}: its checksum no longer matches. */
    private static void replaceDump(Path archive, String dump) throws IOException {
        Path copy = archive.resolveSibling("copy.zip");
        try (ZipFile zip = new ZipFile(archive.toFile());
                ZipOutputStream out = new ZipOutputStream(Files.newOutputStream(copy))) {
            for (ZipEntry entry : Collections.list(zip.entries())) {
                out.putNextEntry(new ZipEntry(entry.getName()));
                if (entry.getName().equals(BackupArchive.DATABASE)) {
                    out.write(dump.getBytes(StandardCharsets.UTF_8));
                } else {
                    try (InputStream in = zip.getInputStream(entry)) {
                        in.transferTo(out);
                    }
                }
                out.closeEntry();
            }
        }
        Files.move(copy, archive, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }

    private void write(String path, byte[] content) throws IOException {
        Path file = dataDir.resolve("files").resolve(path);
        Files.createDirectories(file.getParent());
        Files.write(file, content);
    }

    private Path blob(String name) {
        return dataDir.resolve("backups/blobs").resolve(name);
    }

    private List<String> blobs() throws IOException {
        try (var files = Files.list(dataDir.resolve("backups/blobs"))) {
            return files.map(file -> file.getFileName().toString()).toList();
        }
    }

    private static String hash(byte[] content) {
        return PendingRestoreTest.sha256(content);
    }
}
