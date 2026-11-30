package ru.teacherbox.platform.backup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.time.InstanceTimeZone;

/** The file store of the backups (ADR-0075 §1): files once, garbage collection, both forms restore. */
@SpringBootTest
class BackupStoreTest {

    private static final byte[] TEXTBOOK = "учебник".getBytes(StandardCharsets.UTF_8);
    private static final byte[] PICTURE = {(byte) 0x89, 'P', 'N', 'G', 0, 1, 2};

    @Autowired
    JdbcClient jdbc;

    @TempDir
    Path dataDir;

    private long free = Long.MAX_VALUE;
    private BackupService backups;

    @BeforeEach
    void setUp() throws IOException {
        backups = new BackupService(jdbc, dataDir,
                () -> new BackupProperties("-", 3, false, new BackupProperties.Google(null, "a", "o", "p", "u", 3), null),
                new InstanceTimeZone(ZoneOffset.UTC), null, Clock.systemUTC(), List::of, event -> { },
                directory -> free);
        write("textbooks/a/book.pdf", TEXTBOOK);
        write("boards/b/img.png", PICTURE);
    }

    @Test
    void twoBackupsShareTheBlobsAndTheSecondWritesNoneForUnchangedFiles() throws IOException {
        backups.create();
        assertThat(blobs()).containsExactlyInAnyOrder(hash(TEXTBOOK), hash(PICTURE));
        FileTime old = FileTime.from(Instant.parse("2020-01-01T00:00:00Z"));
        for (String blob : blobs()) {
            Files.setLastModifiedTime(blob(blob), old);
        }
        write("homework/c/copy.pdf", TEXTBOOK);
        byte[] fresh = "новое".getBytes(StandardCharsets.UTF_8);
        write("homework/c/new.txt", fresh);

        backups.create();

        assertThat(blobs()).as("the same content is one blob").containsExactlyInAnyOrder(hash(TEXTBOOK),
                hash(PICTURE), hash(fresh));
        assertThat(Files.getLastModifiedTime(blob(hash(TEXTBOOK)))).isEqualTo(old);
        assertThat(Files.getLastModifiedTime(blob(hash(PICTURE)))).isEqualTo(old);
    }

    @Test
    void aBlobGoesOnlyWhenNoBackupAndNoWaitingRestoreListsIt() throws IOException {
        String first = backups.create().name();
        Files.delete(dataDir.resolve("files/textbooks/a/book.pdf"));
        String second = backups.create().name();

        backups.delete(second);
        assertThat(blobs()).as("the first backup still lists both").hasSize(2);

        Path restore = Files.createDirectories(dataDir.resolve("restore"));
        Files.copy(backups.file(first), restore.resolve(first));
        backups.delete(first);
        assertThat(blobs()).as("the archive waiting in restore/ lists both").hasSize(2);

        Files.delete(restore.resolve(first));
        backups.create();
        assertThat(blobs()).containsExactly(hash(PICTURE));
    }

    @Test
    void whatACrashLeftIsGoneAfterTheNextBackup() throws IOException {
        Files.createDirectories(dataDir.resolve("backups/blobs"));
        Files.writeString(blob("f".repeat(64)), "orphan");
        Files.writeString(blob("blob-1.part"), "half");
        Path partial = Files.writeString(dataDir.resolve("backups/teacherbox-20260101-000000-000.zip.part"), "half");

        backups.create();

        assertThat(blobs()).containsExactlyInAnyOrder(hash(TEXTBOOK), hash(PICTURE));
        assertThat(partial).doesNotExist();
    }

    @Test
    void theStoredFormRestoresEveryFileByteForByte() throws IOException {
        String name = backups.create().name();
        Path restore = Files.createDirectories(dataDir.resolve("restore"));
        Files.copy(backups.file(name), restore.resolve(name), StandardCopyOption.REPLACE_EXISTING);
        String url = "jdbc:h2:file:" + dataDir.resolve("db/teacherbox").toAbsolutePath();

        assertThat(PendingRestore.restore(dataDir, url, "sa", "", Instant.now())).isPresent();

        assertThat(dataDir.resolve("files/textbooks/a/book.pdf")).hasBinaryContent(TEXTBOOK);
        assertThat(dataDir.resolve("files/boards/b/img.png")).hasBinaryContent(PICTURE);
    }

    @Test
    void theSpaceCheckCountsTheLastDumpAndOnlyTheNewFiles() throws IOException {
        long dump = backups.create().size();
        free = dump;
        dump = backups.create().size();

        write("homework/c/new.txt", new byte[10]);
        free = dump + 9;
        assertThatThrownBy(() -> backups.create())
                .isInstanceOfSatisfying(BusinessRuleException.class,
                        e -> assertThat(e.code()).isEqualTo("backup.no-space"));
        free = dump + 10;
        backups.create();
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
        try (Stream<Path> files = Files.list(dataDir.resolve("backups/blobs"))) {
            return files.map(file -> file.getFileName().toString()).toList();
        }
    }

    private static String hash(byte[] content) {
        return PendingRestoreTest.sha256(content);
    }
}
