package ru.teacherbox.platform.backup;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.DigestInputStream;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.function.ToLongFunction;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.error.ConflictException;
import ru.teacherbox.shared.backup.BackupExclusions;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.time.InstanceTimeZone;

/**
 * Creates, lists and rotates backups in {@code <data-dir>/backups}; what the modules leave out
 * ({@link BackupExclusions}, ADR-0037) stays out.
 */
public class BackupService {

    private static final Logger log = LoggerFactory.getLogger(BackupService.class);
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss-SSS");

    /**
     * A backup file.
     *
     * @param kind    why it was made; {@code null} if the manifest names no known kind
     * @param version version of the portal that made it; {@code null} if unknown
     * @param broken  failed its check ({@code <name>.broken}, ADR-0075 §3): not uploaded, not restorable
     */
    public record BackupInfo(String name, long size, Instant createdAt, @Nullable BackupKind kind,
            @Nullable String version, boolean broken) {
    }

    private final JdbcClient jdbc;
    private final Path dataDir;
    private final Path backupDir;
    /** The file store of the backups: {@code blobs/<sha256>}, one file for every copy that lists it. */
    private final Path blobDir;
    /** Read on every use: the administrator changes the days kept without a restart (ADR-0056). */
    private final Supplier<BackupProperties> properties;
    private final InstanceTimeZone timeZone;
    private final @Nullable String appVersion;
    private final Clock clock;
    private final Supplier<List<BackupExclusions>> exclusions;
    private final ApplicationEventPublisher events;
    /** Bytes free on the volume of a directory. */
    private final ToLongFunction<Path> freeSpace;

    public BackupService(JdbcClient jdbc, Path dataDir, Supplier<BackupProperties> properties, InstanceTimeZone timeZone,
            @Nullable String appVersion, Clock clock, Supplier<List<BackupExclusions>> exclusions,
            ApplicationEventPublisher events) {
        this(jdbc, dataDir, properties, timeZone, appVersion, clock, exclusions, events, BackupService::usableSpace);
    }

    BackupService(JdbcClient jdbc, Path dataDir, Supplier<BackupProperties> properties, InstanceTimeZone timeZone,
            @Nullable String appVersion, Clock clock, Supplier<List<BackupExclusions>> exclusions,
            ApplicationEventPublisher events, ToLongFunction<Path> freeSpace) {
        this.jdbc = jdbc;
        this.dataDir = dataDir;
        this.backupDir = dataDir.resolve("backups");
        this.blobDir = backupDir.resolve("blobs");
        this.properties = properties;
        this.timeZone = timeZone;
        this.appVersion = appVersion;
        this.clock = clock;
        this.exclusions = exclusions;
        this.events = events;
        this.freeSpace = freeSpace;
    }

    /** A backup by the teacher or the administrator. */
    public BackupInfo create() {
        return create(BackupKind.MANUAL);
    }

    /**
     * Writes a new backup and deletes the ones older than {@link BackupProperties#keepDays()}. Files new
     * to the store go to {@code blobs/} first; the archive, moved into place last, lists them (ADR-0075).
     *
     * @throws BusinessRuleException {@code backup.no-space} if the free disk space is below the last dump
     *                               plus the files not yet in the store: the new one would most likely not fit
     */
    public synchronized BackupInfo create(BackupKind kind) {
        Instant now = clock.instant();
        try {
            Files.createDirectories(blobDir);
            // a crash between the blobs and the archive leaves blobs no copy lists
            collectGarbage();
            // the files left out are found before the dump, so that it cannot refer to them
            List<BackupExclusions> excluded = exclusions.get();
            Map<String, Path> files = files(skippedFiles(excluded));
            Map<String, String> known = knownHashes(files);
            requireSpace(files, known);
            Path target = uniqueTarget(now);
            Path partial = backupDir.resolve(target.getFileName() + ".part");
            try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(partial))) {
                writeManifest(zip, now, kind);
                String dumpHash = writeDatabase(zip, new BackupDump(excluded.stream()
                        .flatMap(module -> module.tables().stream()).toList()));
                writeChecksums(zip, dumpHash, files, known);
            } catch (IOException | RuntimeException e) {
                Files.deleteIfExists(partial);
                throw e;
            }
            Optional<String> damage = damage(partial, known.keySet(), true);
            Files.move(partial, target, StandardCopyOption.ATOMIC_MOVE);
            if (damage.isPresent()) {
                throw markBroken(target, damage.get());
            }
            BackupInfo info = info(target);
            log.info("Backup {} created ({}, {} bytes)", info.name(), kind, info.size());
            deleteExpired(now);
            events.publishEvent(new BackupCreated(info, kind));
            return info;
        } catch (IOException e) {
            throw new UncheckedIOException("Backup failed", e);
        }
    }

    /**
     * A backup takes about the last dump plus the files new to the store: refuse before a half-written
     * {@code .part} fills the disk.
     */
    private void requireSpace(Map<String, Path> files, Map<String, String> known) throws IOException {
        long needed = list().stream().findFirst().map(BackupInfo::size).orElse(0L);
        for (Map.Entry<String, Path> file : files.entrySet()) {
            if (!known.containsKey(file.getKey())) {
                needed += Files.size(file.getValue());
            }
        }
        long free = freeSpace.applyAsLong(backupDir);
        if (free < needed) {
            log.warn("Backup not created: {} bytes free, {} needed", free, needed);
            throw new BusinessRuleException("backup.no-space",
                    "Not enough free disk space for a backup: " + free + " bytes free, " + needed + " needed",
                    Map.of("free", free, "needed", needed));
        }
    }

    private static long usableSpace(Path directory) {
        try {
            return Files.getFileStore(directory).getUsableSpace();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Newest first. */
    public List<BackupInfo> list() {
        if (!Files.isDirectory(backupDir)) {
            return List.of();
        }
        try (Stream<Path> files = Files.list(backupDir)) {
            return files.filter(file -> BackupArchive.isValidName(file.getFileName().toString()))
                    .map(BackupService::info)
                    .sorted(Comparator.comparing(BackupInfo::name).reversed())
                    .toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public Path file(String name) {
        return find(name).orElseThrow(() -> new NotFoundException("backup.not-found", "Backup not found"));
    }

    public BackupInfo info(String name) {
        return info(file(name));
    }

    public synchronized void delete(String name) {
        try {
            deleteBackup(file(name));
            collectGarbage();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Streams the full, self-contained form of a backup ({@code files/} inside): a download for a move to
     * another server, restorable without this server's store.
     */
    public void writeFull(String name, OutputStream out) {
        try {
            BackupArchive.writeFull(file(name), blobDir, out);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** The hashes of the files a backup lists: the blobs it needs. */
    public Set<String> blobs(String name) {
        return new LinkedHashSet<>(BackupArchive.listedFiles(file(name)).values());
    }

    /** Reads a blob of the store; {@code hash} is one {@link #blobs(String)} gave. */
    public InputStream openBlob(String hash) throws IOException {
        return Files.newInputStream(blobDir.resolve(hash));
    }

    /** Whether the name is one a backup of the portal has, e.g. {@code teacherbox-20261012-033000-000.zip}. */
    public static boolean isBackupName(String name) {
        return BackupArchive.isValidName(name);
    }

    /**
     * Takes a backup made elsewhere (a copy from Google Drive): {@code writer} writes the archive into a
     * temporary file, which becomes a backup if it is one; {@code fetch} writes each blob it lists that the
     * store lacks (hash, temporary file). The hashes are checked before the copy can be restored.
     *
     * @throws ConflictException     if a backup with the name is already here
     * @throws BusinessRuleException if the file is not a backup of the portal
     */
    public synchronized BackupInfo adopt(String name, Consumer<Path> writer, BiConsumer<String, Path> fetch) {
        if (!BackupArchive.isValidName(name)) {
            throw notABackup();
        }
        Path target = backupDir.resolve(name);
        if (Files.exists(target)) {
            throw new ConflictException("backup.exists", "The backup is already on the server");
        }
        try {
            Files.createDirectories(backupDir);
            Path partial = backupDir.resolve(name + ".part");
            try {
                writer.accept(partial);
                if (BackupArchive.manifest(partial).isEmpty() || !BackupArchive.hasDatabase(partial)) {
                    throw notABackup();
                }
                fetchMissing(partial, fetch);
                Files.move(partial, target, StandardCopyOption.ATOMIC_MOVE);
            } finally {
                Files.deleteIfExists(partial);
            }
            Optional<String> damage = damage(target, Set.of(), false);
            if (damage.isPresent()) {
                throw markBroken(target, damage.get());
            }
            BackupInfo info = info(target);
            log.info("Backup {} taken from elsewhere ({} bytes)", info.name(), info.size());
            return info;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Blobs fetched without a copy that lists them (a failure) are garbage for the next backup. */
    private void fetchMissing(Path archive, BiConsumer<String, Path> fetch) throws IOException {
        Files.createDirectories(blobDir);
        for (String hash : new LinkedHashSet<>(BackupArchive.listedFiles(archive).values())) {
            Path blob = blobDir.resolve(hash);
            if (!Files.exists(blob)) {
                Path partial = Files.createTempFile(blobDir, "blob-", ".part");
                try {
                    fetch.accept(hash, partial);
                    Files.move(partial, blob, StandardCopyOption.ATOMIC_MOVE);
                } finally {
                    Files.deleteIfExists(partial);
                }
            }
        }
    }

    /**
     * Before a restore: the hashes of the dump and of every file (the dump ran when the copy was made).
     *
     * @throws BusinessRuleException {@code backup.damaged} if the copy is marked broken or fails the check,
     *                               which marks it
     */
    public synchronized void requireIntact(String name) {
        Path archive = file(name);
        if (Files.exists(marker(archive))) {
            throw new BusinessRuleException("backup.damaged", "The backup failed its check");
        }
        Optional<String> damage = damage(archive, Set.of(), false);
        if (damage.isPresent()) {
            throw markBroken(archive, damage.get());
        }
    }

    /**
     * Checks a copy against its {@value BackupArchive#CHECKSUMS} (ADR-0075 §3, ADR-0076); a blob with a wrong
     * hash is deleted, so that the next backup stores the file again.
     *
     * @param trusted paths whose blobs are not read: after a backup, the ones the last copy listed (their blobs
     *                were checked when stored); before a restore, none
     * @param runDump also run the dump into a throw-away database in {@code backups/.check/}
     * @return what is wrong; empty for a good copy
     */
    private Optional<String> damage(Path archive, Set<String> trusted, boolean runDump) {
        try (ZipFile zip = new ZipFile(archive.toFile())) {
            Map<String, String> listed = BackupArchive.checksums(zip);
            if (!listed.containsKey(BackupArchive.DATABASE)) {
                return Optional.of("No " + BackupArchive.DATABASE + " in " + BackupArchive.CHECKSUMS);
            }
            for (Map.Entry<String, String> entry : listed.entrySet()) {
                if (trusted.contains(entry.getKey())) {
                    continue;
                }
                MessageDigest digest = BackupArchive.sha256();
                try (InputStream in = new DigestInputStream(
                        BackupArchive.open(zip, blobDir, entry.getKey(), entry.getValue()), digest)) {
                    in.transferTo(OutputStream.nullOutputStream());
                }
                if (!BackupArchive.hex(digest).equals(entry.getValue())) {
                    if (zip.getEntry(entry.getKey()) == null) {
                        Files.deleteIfExists(blobDir.resolve(entry.getValue()));
                    }
                    return Optional.of("Wrong checksum of " + entry.getKey());
                }
            }
        } catch (IOException | RuntimeException e) {
            return Optional.of(PendingRestore.reason(e));
        }
        return runDump ? runDump(archive) : Optional.empty();
    }

    /** The dump runs as a restore runs it, into a file database: a big dump must not fill the heap. */
    private Optional<String> runDump(Path archive) {
        Path check = backupDir.resolve(".check");
        try {
            PendingRestore.deleteTree(check);
            Files.createDirectories(check);
            try (Connection connection = DriverManager.getConnection(
                    "jdbc:h2:file:" + check.resolve("check").toAbsolutePath(), "sa", "");
                    PreparedStatement statement = connection.prepareStatement("RUNSCRIPT FROM ?")) {
                statement.setString(1, "zip:" + archive.toAbsolutePath() + "!/" + BackupArchive.DATABASE);
                statement.execute();
                // closed now, not when H2 decides: the next check starts from an empty database
                connection.createStatement().execute("SHUTDOWN");
            }
            return Optional.empty();
        } catch (IOException | SQLException | RuntimeException e) {
            return Optional.of(PendingRestore.reason(e));
        } finally {
            try {
                PendingRestore.deleteTree(check);
            } catch (IOException e) {
                log.warn("{} not deleted; the next check deletes it", check, e);
            }
        }
    }

    /** Leaves the copy with a {@code <name>.broken} beside it (the reason) and tells the teacher. */
    private BusinessRuleException markBroken(Path archive, String reason) {
        try {
            Files.writeString(marker(archive), reason);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        String name = archive.getFileName().toString();
        log.error("Backup {} failed its check: {}", name, reason);
        events.publishEvent(new BackupBroken(name));
        return new BusinessRuleException("backup.damaged", "The backup failed its check: " + reason);
    }

    private static Path marker(Path archive) {
        return archive.resolveSibling(archive.getFileName() + ".broken");
    }

    private static void deleteBackup(Path archive) throws IOException {
        Files.deleteIfExists(archive);
        Files.deleteIfExists(marker(archive));
    }

    private static BusinessRuleException notABackup() {
        return new BusinessRuleException("backup.damaged", "The file is not a backup of the portal");
    }

    /** Version of the running portal; {@code null} in development. */
    public @Nullable String appVersion() {
        return appVersion;
    }

    private Optional<Path> find(String name) {
        if (!BackupArchive.isValidName(name)) {
            return Optional.empty();
        }
        Path file = backupDir.resolve(name);
        return Files.isRegularFile(file) ? Optional.of(file) : Optional.empty();
    }

    /** Fixed-width names sort chronologically; a name taken in the same millisecond moves on. */
    private Path uniqueTarget(Instant now) {
        Instant stamp = now;
        Path target = target(stamp);
        while (Files.exists(target)) {
            stamp = stamp.plusMillis(1);
            target = target(stamp);
        }
        return target;
    }

    private Path target(Instant stamp) {
        return backupDir.resolve("teacherbox-" + STAMP.format(stamp.atZone(timeZone.zoneId())) + ".zip");
    }

    private void writeManifest(ZipOutputStream zip, Instant now, BackupKind kind) throws IOException {
        zip.putNextEntry(new ZipEntry(BackupArchive.MANIFEST));
        StringBuilder manifest = new StringBuilder()
                .append(BackupArchive.FORMAT_KEY).append('=').append(BackupArchive.FORMAT).append('\n')
                .append(BackupArchive.CREATED_AT_KEY).append('=').append(now).append('\n')
                .append(BackupArchive.KIND_KEY).append('=').append(kind.name()).append('\n');
        if (appVersion != null) {
            manifest.append(BackupArchive.VERSION_KEY).append('=').append(appVersion).append('\n');
        }
        zip.write(manifest.toString().getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    /** Paths below {@code files/} of the files the modules leave out. */
    private static Set<String> skippedFiles(List<BackupExclusions> excluded) {
        Set<String> paths = new HashSet<>();
        for (BackupExclusions module : excluded) {
            module.files().forEach(key -> paths.add(module.namespace() + "/" + key));
        }
        return paths;
    }

    /**
     * Streams the H2 {@code SCRIPT} result (one SQL statement per row) into the archive.
     *
     * @return SHA-256 of the dump
     */
    private String writeDatabase(ZipOutputStream zip, BackupDump dump) throws IOException {
        zip.putNextEntry(new ZipEntry(BackupArchive.DATABASE));
        MessageDigest digest = BackupArchive.sha256();
        // Not closed on purpose: that would close the zip stream; flushed before the entry ends.
        BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(new DigestOutputStream(zip, digest),
                StandardCharsets.UTF_8));
        jdbc.sql("SCRIPT").query((java.sql.ResultSet rs) -> {
            try {
                String row = rs.getString(1);
                if (dump.keep(row)) {
                    writer.write(row);
                    writer.newLine();
                }
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        });
        writer.flush();
        zip.closeEntry();
        return BackupArchive.hex(digest);
    }

    /** The files of the copy by their entry name ({@code files/<path>}), sorted. */
    private Map<String, Path> files(Set<String> skipped) throws IOException {
        Path files = dataDir.resolve("files");
        Map<String, Path> found = new TreeMap<>();
        if (!Files.isDirectory(files)) {
            return found;
        }
        try (Stream<Path> tree = Files.walk(files)) {
            tree.filter(Files::isRegularFile).forEach(file -> {
                String relative = files.relativize(file).toString().replace('\\', '/');
                if (!skipped.contains(relative)) {
                    found.put(BackupArchive.FILES + relative, file);
                }
            });
        }
        return found;
    }

    /**
     * Hashes without reading the files again: {@code FileStorage} files never change, so a path the last
     * copy lists with a blob of the same size has that blob's hash.
     */
    private Map<String, String> knownHashes(Map<String, Path> files) throws IOException {
        Map<String, String> known = new HashMap<>();
        Optional<BackupInfo> last = list().stream().findFirst();
        if (last.isEmpty()) {
            return known;
        }
        for (Map.Entry<String, String> listed : BackupArchive.listedFiles(backupDir.resolve(last.get().name()))
                .entrySet()) {
            Path file = files.get(listed.getKey());
            Path blob = blobDir.resolve(listed.getValue());
            if (file != null && Files.isRegularFile(blob) && Files.size(blob) == Files.size(file)) {
                known.put(listed.getKey(), listed.getValue());
            }
        }
        return known;
    }

    /** Puts the files new to the store into {@code blobs/} and lists the dump and every file. */
    private void writeChecksums(ZipOutputStream zip, String dumpHash, Map<String, Path> files,
            Map<String, String> known) throws IOException {
        StringBuilder lines = new StringBuilder(dumpHash + "  " + BackupArchive.DATABASE + "\n");
        for (Map.Entry<String, Path> file : files.entrySet()) {
            String hash = known.containsKey(file.getKey()) ? known.get(file.getKey()) : store(file.getValue());
            lines.append(hash).append("  ").append(file.getKey()).append('\n');
        }
        zip.putNextEntry(new ZipEntry(BackupArchive.CHECKSUMS));
        zip.write(lines.toString().getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    /** Hashes the file while copying it into the store; a blob already there is kept. */
    private String store(Path file) throws IOException {
        MessageDigest digest = BackupArchive.sha256();
        Path partial = Files.createTempFile(blobDir, "blob-", ".part");
        try (InputStream in = new DigestInputStream(Files.newInputStream(file), digest)) {
            Files.copy(in, partial, StandardCopyOption.REPLACE_EXISTING);
        }
        String hash = BackupArchive.hex(digest);
        Path blob = blobDir.resolve(hash);
        if (Files.exists(blob)) {
            Files.delete(partial);
        } else {
            Files.move(partial, blob, StandardCopyOption.ATOMIC_MOVE);
        }
        return hash;
    }

    /**
     * Deletes the blobs no backup in {@code backups/} and no archive waiting in {@code restore/} lists, and
     * the {@code *.part} left by a failed backup. Runs under the lock of {@link #create(BackupKind)}.
     */
    private void collectGarbage() throws IOException {
        if (!Files.isDirectory(blobDir)) {
            return;
        }
        Set<String> listed = new HashSet<>();
        Stream.concat(archives(backupDir).filter(file -> BackupArchive.isValidName(file.getFileName().toString())),
                archives(dataDir.resolve("restore")))
                .forEach(archive -> listed.addAll(BackupArchive.listedFiles(archive).values()));
        List<Path> garbage;
        try (Stream<Path> blobs = Files.list(blobDir); Stream<Path> backups = Files.list(backupDir)) {
            garbage = Stream.concat(blobs.filter(blob -> !listed.contains(blob.getFileName().toString())),
                    backups.filter(file -> file.getFileName().toString().endsWith(".part"))).toList();
        }
        for (Path file : garbage) {
            Files.deleteIfExists(file);
        }
        if (!garbage.isEmpty()) {
            log.info("{} blobs and partial files no backup lists deleted", garbage.size());
        }
    }

    /** The {@code .zip} files directly in a directory. */
    private static Stream<Path> archives(Path directory) {
        if (!Files.isDirectory(directory)) {
            return Stream.empty();
        }
        try (Stream<Path> files = Files.list(directory)) {
            return files.filter(file -> Files.isRegularFile(file) && file.getFileName().toString().endsWith(".zip"))
                    .toList().stream();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Backups of every kind live {@link BackupProperties#keepDays()} days. */
    private void deleteExpired(Instant now) throws IOException {
        Instant oldest = now.minus(properties.get().retention());
        for (BackupInfo backup : list()) {
            if (backup.createdAt().isBefore(oldest)) {
                deleteBackup(backupDir.resolve(backup.name()));
                log.info("Old backup {} deleted", backup.name());
            }
        }
        collectGarbage();
    }

    private static BackupInfo info(Path file) {
        try {
            Properties manifest = BackupArchive.manifest(file).orElseGet(Properties::new);
            return new BackupInfo(file.getFileName().toString(), Files.size(file),
                    Files.getLastModifiedTime(file).toInstant(), kind(manifest.getProperty(BackupArchive.KIND_KEY)),
                    manifest.getProperty(BackupArchive.VERSION_KEY), Files.exists(marker(file)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static @Nullable BackupKind kind(@Nullable String value) {
        if (value == null) {
            return null;
        }
        try {
            return BackupKind.valueOf(value);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
