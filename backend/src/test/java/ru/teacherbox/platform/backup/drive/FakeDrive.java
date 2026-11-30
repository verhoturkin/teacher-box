package ru.teacherbox.platform.backup.drive;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * An in-memory Drive behind a mocked {@link DriveApi}: the portal's folder and its {@value CloudBackupService#BLOBS}
 * subfolder, files listed newest name first; no network.
 */
final class FakeDrive {

    static final String BLOBS_ID = "blobs-1";

    record File(String id, String parent, String name, byte[] content, Instant createdAt) {
    }

    private final Map<String, File> files = new LinkedHashMap<>();
    private final Supplier<Instant> clock;
    private int next;

    FakeDrive(DriveApi api, String folderId, Supplier<Instant> clock) {
        this.clock = clock;
        when(api.folderExists(anyString(), eq(folderId))).thenReturn(true);
        when(api.subfolder(anyString(), eq(folderId), eq(CloudBackupService.BLOBS))).thenReturn(BLOBS_ID);
        when(api.list(anyString(), anyString())).thenAnswer(call -> list(call.getArgument(1)));
        when(api.upload(anyString(), anyString(), any()))
                .thenAnswer(call -> put(call.getArgument(1), call.<Path>getArgument(2).getFileName().toString(),
                        Files.readAllBytes(call.getArgument(2)), clock.get()));
        doAnswer(call -> {
            call.<DriveApi.Receiver>getArgument(2).accept(new ByteArrayInputStream(file(call.getArgument(1)).content()));
            return null;
        }).when(api).download(anyString(), anyString(), any());
        doAnswer(call -> files.remove(call.<String>getArgument(1))).when(api).delete(anyString(), anyString());
    }

    String put(String parent, String name, byte[] content, Instant createdAt) {
        String id = "file-" + ++next;
        files.put(id, new File(id, parent, name, content, createdAt));
        return id;
    }

    /** Puts {@code content} encrypted, as an upload would. */
    String putEncrypted(String parent, String name, byte[] content, BackupCipher cipher) throws IOException {
        ByteArrayOutputStream sealed = new ByteArrayOutputStream();
        cipher.encrypt(new ByteArrayInputStream(content), sealed);
        return put(parent, name, sealed.toByteArray(), clock.get());
    }

    File file(String id) {
        return files.get(id);
    }

    List<DriveApi.DriveFile> list(String parent) {
        return files.values().stream().filter(file -> file.parent().equals(parent))
                .sorted(Comparator.comparing(File::name).reversed())
                .map(file -> new DriveApi.DriveFile(file.id(), file.name(), file.content().length, file.createdAt()))
                .toList();
    }

    List<String> names(String parent) {
        return list(parent).stream().map(DriveApi.DriveFile::name).toList();
    }

    byte[] decrypted(String parent, String name, BackupCipher cipher) throws IOException {
        File found = files.values().stream().filter(file -> file.parent().equals(parent) && file.name().equals(name))
                .findFirst().orElseThrow();
        ByteArrayOutputStream plain = new ByteArrayOutputStream();
        cipher.decrypt(new ByteArrayInputStream(found.content()), plain);
        return plain.toByteArray();
    }
}
