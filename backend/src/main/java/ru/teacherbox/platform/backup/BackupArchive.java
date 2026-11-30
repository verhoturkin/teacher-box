package ru.teacherbox.platform.backup;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * Layout of a backup archive (a zip file, format 2, ADR-0075):
 * <pre>
 * manifest.properties   format version, creation time, kind and version of the portal
 * database.sql          logical dump of the whole H2 database (H2 {@code SCRIPT})
 * checksums.sha256      {@code sha256sum} lines: the dump and every file of the copy ({@code files/<path>})
 * files/...             only in the full form (a download): the files themselves
 * </pre>
 * A copy on the server has no {@code files/}: a file is the blob {@code backups/blobs/<sha256>}.
 * A logical dump survives H2 upgrades, unlike a binary copy of the database file.
 */
final class BackupArchive {

    static final String MANIFEST = "manifest.properties";
    static final String DATABASE = "database.sql";
    static final String CHECKSUMS = "checksums.sha256";
    static final String FILES = "files/";
    static final int FORMAT = 2;
    static final Pattern NAME = Pattern.compile("teacherbox-\\d{8}-\\d{6}-\\d{3}\\.zip");
    private static final Pattern HASH = Pattern.compile("[0-9a-f]{64}");

    /** Keys of the manifest. */
    static final String FORMAT_KEY = "format";
    static final String CREATED_AT_KEY = "createdAt";
    static final String KIND_KEY = "kind";
    static final String VERSION_KEY = "version";

    private BackupArchive() {
    }

    static boolean isValidName(String name) {
        return NAME.matcher(name).matches();
    }

    /** The manifest of an archive; empty for a file that is not a readable archive. */
    static Optional<Properties> manifest(Path archive) {
        try (ZipFile zip = new ZipFile(archive.toFile())) {
            ZipEntry entry = zip.getEntry(MANIFEST);
            if (entry == null) {
                return Optional.of(new Properties());
            }
            Properties manifest = new Properties();
            try (InputStream in = zip.getInputStream(entry)) {
                manifest.load(in);
            }
            return Optional.of(manifest);
        } catch (IOException e) {
            return Optional.empty();
        }
    }

    /** Whether the archive has a database dump. */
    static boolean hasDatabase(Path archive) {
        try (ZipFile zip = new ZipFile(archive.toFile())) {
            return zip.getEntry(DATABASE) != null;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Entry names of {@value #CHECKSUMS} and their hashes, in its order.
     *
     * @throws IllegalStateException if the archive has none or a line is not {@code <sha256>  <name>}
     */
    static Map<String, String> checksums(ZipFile zip) throws IOException {
        ZipEntry entry = zip.getEntry(CHECKSUMS);
        if (entry == null) {
            throw new IllegalStateException("The archive has no " + CHECKSUMS);
        }
        Map<String, String> hashes = new LinkedHashMap<>();
        try (BufferedReader lines = new BufferedReader(
                new InputStreamReader(zip.getInputStream(entry), StandardCharsets.UTF_8))) {
            for (String line = lines.readLine(); line != null; line = lines.readLine()) {
                int space = line.indexOf("  ");
                // the hash names a blob file: nothing but 64 hex digits may reach the path
                if (space < 0 || !HASH.matcher(line.substring(0, space)).matches()) {
                    throw new IllegalStateException("Damaged line in " + CHECKSUMS + ": " + line);
                }
                hashes.put(line.substring(space + 2), line.substring(0, space));
            }
        }
        return hashes;
    }

    /** Hashes of the files an archive lists; none for an archive that cannot be read. */
    static Map<String, String> listedFiles(Path archive) {
        try (ZipFile zip = new ZipFile(archive.toFile())) {
            Map<String, String> files = new LinkedHashMap<>(checksums(zip));
            files.keySet().removeIf(name -> !name.startsWith(FILES));
            return files;
        } catch (IOException | IllegalStateException e) {
            return Collections.emptyMap();
        }
    }

    /** One rule for both forms: the file's own entry if the archive has it, otherwise the blob of its hash. */
    static InputStream open(ZipFile zip, Path blobs, String name, String hash) throws IOException {
        ZipEntry entry = zip.getEntry(name);
        if (entry != null) {
            return zip.getInputStream(entry);
        }
        Path blob = blobs.resolve(hash);
        if (!Files.isRegularFile(blob)) {
            throw new IllegalStateException("The backup is damaged: no file for " + name);
        }
        return Files.newInputStream(blob);
    }

    /** Streams the full, self-contained form of an archive: its entries plus {@code files/} from the blobs. */
    static void writeFull(Path archive, Path blobs, OutputStream out) throws IOException {
        try (ZipFile zip = new ZipFile(archive.toFile())) {
            ZipOutputStream full = new ZipOutputStream(out);
            for (ZipEntry entry : Collections.list(zip.entries())) {
                if (!entry.getName().startsWith(FILES)) {
                    full.putNextEntry(new ZipEntry(entry.getName()));
                    try (InputStream in = zip.getInputStream(entry)) {
                        in.transferTo(full);
                    }
                    full.closeEntry();
                }
            }
            for (Map.Entry<String, String> file : checksums(zip).entrySet()) {
                if (file.getKey().startsWith(FILES)) {
                    full.putNextEntry(new ZipEntry(file.getKey()));
                    try (InputStream in = open(zip, blobs, file.getKey(), file.getValue())) {
                        in.transferTo(full);
                    }
                    full.closeEntry();
                }
            }
            // finished, not closed: the caller owns the stream
            full.finish();
        }
    }

    static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String hex(MessageDigest digest) {
        return HexFormat.of().formatHex(digest.digest());
    }

    /**
     * Resolves a zip entry below {@code target}, rejecting entries that would escape it (zip slip).
     */
    static Path safeResolve(Path target, String entryName) {
        Path resolved = target.resolve(entryName).normalize();
        if (!resolved.startsWith(target.normalize())) {
            throw new IllegalStateException("Illegal entry in backup archive: " + entryName);
        }
        return resolved;
    }
}
