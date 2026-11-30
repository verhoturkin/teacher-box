package ru.teacherbox.platform.backup.drive;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import ru.teacherbox.platform.backup.BackupCreated;
import ru.teacherbox.platform.backup.BackupFailures;
import ru.teacherbox.platform.backup.BackupProperties;
import ru.teacherbox.platform.backup.BackupService;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.shared.error.ConflictException;
import ru.teacherbox.shared.error.NotFoundException;
import ru.teacherbox.shared.http.GoogleOAuth;
import ru.teacherbox.shared.portal.Portal;

/**
 * Copies of the backups in the teacher's Google Drive (ADR-0037): the connection (OAuth, web server
 * flow), the upload of every scheduled and manual backup into the portal's folder, the rotation there
 * and taking a copy back to the server. Uploads and downloads run one at a time in the background; a
 * failed automatic upload notifies the teacher. The Drive holds each file once (ADR-0075 §2): encrypted
 * archives {@code <name>.enc} and the subfolder {@value #BLOBS} with {@code <sha256>.<key id>}.
 */
public class CloudBackupService implements AutoCloseable {

    /** Path of the OAuth redirect; the teacher registers it in Google Cloud. */
    public static final String CALLBACK_PATH = "/api/public/backups/google/callback";
    static final Duration AUTHORIZATION_TTL = Duration.ofMinutes(10);
    private static final Duration TOKEN_MARGIN = Duration.ofMinutes(1);
    static final String BLOBS = "blobs";
    static final String ENCRYPTED = ".enc";
    private static final Logger log = LoggerFactory.getLogger(CloudBackupService.class);
    /** Uploads by time, newest first; an unknown time first. */
    private static final Comparator<DriveApi.DriveFile> NEWEST_FIRST = Comparator.comparing(DriveApi.DriveFile::createdAt,
            Comparator.nullsFirst(Comparator.<Instant>reverseOrder()));

    /** What runs in the background. */
    public enum Task {
        UPLOAD,
        /** A copy from the Drive is coming to the server. */
        DOWNLOAD
    }

    /** @param name the backup's file name */
    public record Running(Task task, String name) {
    }

    /**
     * @param lastError    why the last upload or download failed, or why the connection was lost
     * @param running      what runs in the background now
     * @param callbackPath path of the redirect URI to register in Google Cloud
     */
    public record DriveStatus(
            boolean clientConfigured,
            @Nullable String clientId,
            boolean connected,
            @Nullable String account,
            @Nullable Instant connectedAt,
            @Nullable Instant lastUploadAt,
            @Nullable String lastUploadName,
            @Nullable String lastError,
            @Nullable Running running,
            String callbackPath) {
    }

    /** A backup in the Drive. */
    public record CloudBackup(String id, String name, long size, @Nullable Instant createdAt) {
    }

    /** How the OAuth redirect ended. */
    public enum AuthorizationResult {
        CONNECTED,
        /** The teacher declined on Google's consent page. */
        DENIED,
        /** Unknown, used or expired state: start again. */
        EXPIRED,
        FAILED
    }

    private record PendingAuthorization(String redirectUri, Instant expiresAt) {
    }

    private record AccessToken(String value, Instant expiresAt) {
    }

    private final DriveApi api;
    private final DriveConnectionStore store;
    private final BackupService backups;
    /** Read on every use: the administrator changes the days kept without a restart (ADR-0056). */
    private final Supplier<BackupProperties> properties;
    private final Portal portal;
    private final Clock clock;
    private final BackupFailures failures;
    private final Executor executor;
    /** {@code null} without {@code TEACHERBOX_BACKUP_KEY}: nothing goes to the Drive. */
    private final @Nullable BackupCipher cipher;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, PendingAuthorization> authorizations = new ConcurrentHashMap<>();
    private volatile @Nullable AccessToken accessToken;
    private volatile @Nullable Running running;

    /**
     * @param failures tells the teacher that an automatic upload failed
     * @param executor runs uploads and downloads one at a time
     * @param key      {@code TEACHERBOX_BACKUP_KEY}; blank — none
     * @throws IllegalArgumentException if the key is not 32 bytes in base64: the portal does not start
     */
    public CloudBackupService(DriveApi api, DriveConnectionStore store, BackupService backups,
            Supplier<BackupProperties> properties, Portal portal, Clock clock, BackupFailures failures,
            Executor executor, @Nullable String key) {
        this.api = api;
        this.store = store;
        this.backups = backups;
        this.properties = properties;
        this.portal = portal;
        this.clock = clock;
        this.failures = failures;
        this.executor = executor;
        this.cipher = key == null || key.isBlank() ? null : BackupCipher.of(key);
    }

    public DriveStatus status() {
        DriveConnection connection = store.load();
        GoogleOAuth.Client client = client(connection);
        return new DriveStatus(client != null, client == null ? null : client.id(), connection.isConnected(), connection.account(),
                connection.connectedAt(), connection.lastUploadAt(), connection.lastUploadName(),
                connection.lastError(), running, CALLBACK_PATH);
    }

    /** Stores the OAuth client entered in the interface. */
    public void saveClient(String clientId, String clientSecret) {
        String id = clientId.strip();
        String secret = clientSecret.strip();
        if (id.isEmpty() || secret.isEmpty()) {
            throw new BusinessRuleException("backup.google-client-missing", "Enter the client id and secret");
        }
        store.update(connection -> connection.withClient(id, secret));
    }

    /**
     * Starts the authorization: the returned address opens Google's consent page, which then redirects to
     * {@link #CALLBACK_PATH} at the portal address.
     *
     * @param origin address the teacher uses to open the portal; used while the portal address is not set
     */
    public String authorize(String origin) {
        GoogleOAuth.Client client = requireClient(store.load());
        String redirectUri = portal.link(CALLBACK_PATH).orElseGet(() -> origin(origin) + CALLBACK_PATH);
        Instant now = clock.instant();
        authorizations.values().removeIf(pending -> pending.expiresAt().isBefore(now));
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String state = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        authorizations.put(state, new PendingAuthorization(redirectUri, now.plus(AUTHORIZATION_TTL)));
        return api.authorizationUrl(client.id(), redirectUri, state);
    }

    /** Finishes the authorization with Google's answer to the redirect URI. */
    public AuthorizationResult complete(@Nullable String state, @Nullable String code, @Nullable String error) {
        PendingAuthorization pending = state == null ? null : authorizations.remove(state);
        if (pending == null || pending.expiresAt().isBefore(clock.instant())) {
            return AuthorizationResult.EXPIRED;
        }
        if (error != null || code == null || code.isBlank()) {
            return AuthorizationResult.DENIED;
        }
        DriveConnection connection = store.load();
        try {
            GoogleOAuth.Client client = requireClient(connection);
            GoogleOAuth.Tokens tokens = api.exchangeCode(client, code, pending.redirectUri());
            if (tokens.refreshToken() == null) {
                throw new DriveException("Google did not return a refresh token");
            }
            String folderId = connection.folderId() != null
                    && api.folderExists(tokens.accessToken(), connection.folderId())
                    ? connection.folderId()
                    : api.createFolder(tokens.accessToken(), portal.name());
            String account = api.account(tokens.accessToken());
            Instant now = clock.instant();
            store.update(current -> current.connected(tokens.refreshToken(), folderId, account, now));
            accessToken = new AccessToken(tokens.accessToken(), now.plusSeconds(tokens.expiresInSeconds()));
            log.info("Google Drive connected for backups");
            return AuthorizationResult.CONNECTED;
        } catch (DriveException | BusinessRuleException e) {
            log.warn("Google Drive authorization failed: {}", e.getMessage());
            store.update(current -> current.failed(e.getMessage()));
            return AuthorizationResult.FAILED;
        }
    }

    /** Revokes the access; the copies stay in the Drive and the teacher may delete them. */
    public void disconnect() {
        String token = store.load().refreshToken();
        if (token != null) {
            try {
                api.revoke(token);
            } catch (DriveException e) {
                log.warn("Could not revoke the Google Drive token: {}", e.getMessage());
            }
        }
        accessToken = null;
        store.update(connection -> connection.disconnected(null));
    }

    /** Every scheduled and manual backup goes to the Drive once it is connected (not those before a restore or a reset). */
    @EventListener
    public void on(BackupCreated created) {
        if (created.kind().isCopiedToDrive() && store.load().isConnected()) {
            String name = created.backup().name();
            executor.execute(() -> upload(name, true));
        }
    }

    /** Sends a backup of the server to the Drive in the background. */
    public void requestUpload(String name) {
        requireConnected();
        requireCipher();
        if (backups.info(name).broken()) {
            throw new BusinessRuleException("backup.damaged", "The backup failed its check");
        }
        executor.execute(() -> upload(name, false));
    }

    /** Backups in the Drive, newest first. */
    public List<CloudBackup> list() {
        DriveConnection connection = requireConnected();
        String folderId = connection.folderId();
        if (folderId == null) {
            return List.of();
        }
        return copies(connection, folderId).stream()
                .map(file -> new CloudBackup(file.id(), backupName(file), file.size(), file.createdAt()))
                .toList();
    }

    /**
     * Brings a backup from the Drive to the server in the background; it can then be restored.
     *
     * @throws NotFoundException if the Drive has no such backup
     * @throws ConflictException if the backup is already on the server
     */
    public CloudBackup requestDownload(String id) {
        requireCipher();
        CloudBackup backup = list().stream().filter(file -> file.id().equals(id)).findFirst()
                .orElseThrow(() -> new NotFoundException("backup.not-found", "Backup not found"));
        if (backups.list().stream().anyMatch(local -> local.name().equals(backup.name()))) {
            throw new ConflictException("backup.exists", "The backup is already on the server");
        }
        executor.execute(() -> download(backup));
        return backup;
    }

    /**
     * For the administrator's integration checks: asks Google about the account (the address itself is not
     * shown to the administrator).
     *
     * @return {@code false} if the Drive is not connected
     * @throws DriveException if Google does not answer or no longer accepts the access
     */
    public boolean checkConnection() {
        DriveConnection connection = store.load();
        if (!connection.isConnected()) {
            return false;
        }
        withToken(connection, api::account);
        return true;
    }

    @Override
    public void close() {
        if (executor instanceof ExecutorService service) {
            service.shutdownNow();
        }
    }

    /** @param automatic the backup was just made, nobody waits for the upload: a failure notifies the teacher */
    void upload(String name, boolean automatic) {
        running = new Running(Task.UPLOAD, name);
        try {
            DriveConnection connection = store.load();
            if (!connection.isConnected()) {
                return;
            }
            BackupCipher key = requireCipher();
            String folderId = withToken(connection, token -> folder(token, connection));
            String blobsId = withToken(connection, token -> api.subfolder(token, folderId, BLOBS));
            Set<String> present = new HashSet<>();
            withToken(connection, token -> api.list(token, blobsId)).forEach(blob -> present.add(blob.name()));
            int uploaded = 0;
            for (String hash : backups.blobs(name)) {
                if (present.add(hash + "." + key.id())) {
                    uploadEncrypted(connection, blobsId, hash + "." + key.id(), () -> backups.openBlob(hash), key);
                    uploaded++;
                }
            }
            // last: a copy in the Drive never lacks its blobs
            uploadEncrypted(connection, folderId, name + ENCRYPTED, () -> Files.newInputStream(backups.file(name)), key);
            store.update(current -> current.uploaded(name, clock.instant()));
            log.info("Backup {} uploaded to Google Drive with {} new files", name, uploaded);
            rotate(connection, folderId, blobsId, key);
        } catch (DriveException | NotFoundException | BusinessRuleException e) {
            failed("upload of " + name, e);
            if (automatic) {
                failures.uploadFailed(name);
            }
        } finally {
            running = null;
        }
    }

    private interface Source {
        InputStream open() throws IOException;
    }

    /** Encrypts into a temporary file named as in the Drive, then uploads it. */
    private void uploadEncrypted(DriveConnection connection, String folderId, String driveName, Source source,
            BackupCipher key) {
        try {
            Path directory = Files.createTempDirectory("teacherbox-upload");
            Path sealed = directory.resolve(driveName);
            try {
                try (InputStream in = source.open(); OutputStream out = Files.newOutputStream(sealed)) {
                    key.encrypt(in, out);
                }
                withToken(connection, token -> api.upload(token, folderId, sealed));
            } finally {
                Files.deleteIfExists(sealed);
                Files.delete(directory);
            }
        } catch (IOException | UncheckedIOException e) {
            throw new DriveException("File " + driveName + " could not be prepared: " + e.getMessage());
        }
    }

    private void download(CloudBackup backup) {
        running = new Running(Task.DOWNLOAD, backup.name());
        try {
            DriveConnection connection = store.load();
            BackupCipher key = requireCipher();
            String folderId = withToken(connection, token -> folder(token, connection));
            String blobsId = withToken(connection, token -> api.subfolder(token, folderId, BLOBS));
            Map<String, String> blobIds = new HashMap<>();
            withToken(connection, token -> api.list(token, blobsId)).forEach(blob -> blobIds.put(blob.name(), blob.id()));
            backups.adopt(backup.name(), partial -> fetch(connection, backup.id(), partial, key), (hash, partial) -> {
                String id = blobIds.get(hash + "." + key.id());
                if (id == null) {
                    throw new BusinessRuleException("backup.damaged", "The Drive has no file " + hash);
                }
                fetch(connection, id, partial, key);
            });
            store.update(current -> current.failed(null));
        } catch (DriveException | BusinessRuleException | ConflictException e) {
            failed("download of " + backup.name(), e);
        } finally {
            running = null;
        }
    }

    /** Downloads and decrypts a file of the Drive into {@code target}. */
    private void fetch(DriveConnection connection, String fileId, Path target, BackupCipher key) {
        withToken(connection, token -> {
            api.download(token, fileId, in -> {
                try (OutputStream out = Files.newOutputStream(target)) {
                    key.decrypt(in, out);
                }
            });
            return target;
        });
    }

    /**
     * The folder keeps the {@link BackupProperties.Google#kept()} newest uploads, none older than
     * {@link BackupProperties#keepDays()}; the rest are deleted. A file whose upload time is unknown
     * counts as the newest. Then the blobs no kept copy lists go; what a copy lists the server's archive of
     * the same name tells, so with a kept copy the server lacks nothing is deleted.
     */
    private void rotate(DriveConnection connection, String folderId, String blobsId, BackupCipher key) {
        BackupProperties current = properties.get();
        Instant oldest = clock.instant().minus(current.retention());
        List<DriveApi.DriveFile> copies = copies(connection, folderId).stream().sorted(NEWEST_FIRST).toList();
        int kept = current.google().kept();
        List<DriveApi.DriveFile> old = new ArrayList<>();
        for (int i = 0; i < copies.size(); i++) {
            DriveApi.DriveFile file = copies.get(i);
            if (i >= kept || file.createdAt() != null && file.createdAt().isBefore(oldest)) {
                old.add(file);
            }
        }
        for (DriveApi.DriveFile file : old) {
            withToken(connection, token -> {
                api.delete(token, file.id());
                return file;
            });
            log.info("Old backup {} deleted from Google Drive", file.name());
        }
        Set<String> onServer = new HashSet<>();
        backups.list().forEach(backup -> onServer.add(backup.name()));
        List<String> remaining = copies.stream().filter(file -> !old.contains(file)).map(CloudBackupService::backupName)
                .toList();
        if (!onServer.containsAll(remaining)) {
            return;
        }
        Set<String> listed = new HashSet<>();
        remaining.forEach(name -> backups.blobs(name).forEach(hash -> listed.add(hash + "." + key.id())));
        List<DriveApi.DriveFile> garbage = withToken(connection, token -> api.list(token, blobsId)).stream()
                .filter(blob -> !listed.contains(blob.name())).toList();
        for (DriveApi.DriveFile blob : garbage) {
            withToken(connection, token -> {
                api.delete(token, blob.id());
                return blob;
            });
        }
        if (!garbage.isEmpty()) {
            log.info("{} files no kept backup lists deleted from Google Drive", garbage.size());
        }
    }

    /** The encrypted archives in the portal's folder. */
    private List<DriveApi.DriveFile> copies(DriveConnection connection, String folderId) {
        return withToken(connection, token -> api.list(token, folderId)).stream()
                .filter(file -> file.name().endsWith(ENCRYPTED) && BackupService.isBackupName(backupName(file)))
                .toList();
    }

    private static String backupName(DriveApi.DriveFile file) {
        return file.name().substring(0, file.name().length() - ENCRYPTED.length());
    }

    /** Without the key nothing leaves the server unencrypted (ADR-0075 §4). */
    private BackupCipher requireCipher() {
        if (cipher == null) {
            throw new BusinessRuleException("backup.no-key",
                    "Set TEACHERBOX_BACKUP_KEY to send backups to Google Drive");
        }
        return cipher;
    }

    /** The portal's folder; made again if the teacher deleted it. */
    private String folder(String token, DriveConnection connection) {
        String folderId = connection.folderId();
        if (folderId != null && api.folderExists(token, folderId)) {
            return folderId;
        }
        String created = api.createFolder(token, portal.name());
        store.update(current -> current.withFolder(created));
        return created;
    }

    private void failed(String action, RuntimeException e) {
        log.warn("Google Drive {} failed: {}", action, e.getMessage());
        if (e instanceof DriveAuthException) {
            accessToken = null;
            store.update(current -> current.disconnected(e.getMessage()));
        } else {
            store.update(current -> current.failed(e.getMessage()));
        }
    }

    private interface WithToken<T> {
        T run(String accessToken);
    }

    /** Runs the call with a fresh access token; a rejected token is refreshed and the call made once more. */
    private <T> T withToken(DriveConnection connection, WithToken<T> call) {
        AccessToken token = accessToken;
        if (token == null || token.expiresAt().minus(TOKEN_MARGIN).isBefore(clock.instant())) {
            token = refresh(connection);
        }
        try {
            return call.run(token.value());
        } catch (DriveAuthException e) {
            return call.run(refresh(connection).value());
        }
    }

    private AccessToken refresh(DriveConnection connection) {
        String refreshToken = connection.refreshToken();
        if (refreshToken == null) {
            throw new DriveAuthException("Google Drive is not connected");
        }
        GoogleOAuth.Tokens tokens = api.refresh(requireClient(connection), refreshToken);
        AccessToken token = new AccessToken(tokens.accessToken(), clock.instant().plusSeconds(tokens.expiresInSeconds()));
        accessToken = token;
        return token;
    }

    private DriveConnection requireConnected() {
        DriveConnection connection = store.load();
        if (!connection.isConnected()) {
            throw new BusinessRuleException("backup.google-not-connected", "Google Drive is not connected");
        }
        return connection;
    }

    /** The client entered in the interface (ADR-0056). */
    private static GoogleOAuth.@Nullable Client client(DriveConnection connection) {
        String id = connection.clientId();
        String secret = connection.clientSecret();
        return id == null || secret == null ? null : new GoogleOAuth.Client(id, secret);
    }

    private GoogleOAuth.Client requireClient(DriveConnection connection) {
        GoogleOAuth.Client client = client(connection);
        if (client == null) {
            throw new BusinessRuleException("backup.google-client-missing", "Enter the client id and secret");
        }
        return client;
    }

    /** Only the scheme, host and port of the address the teacher opened the portal with. */
    private static String origin(String origin) {
        URI uri;
        try {
            uri = URI.create(origin.strip());
        } catch (IllegalArgumentException e) {
            throw invalidOrigin();
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https") || uri.getHost() == null) {
            throw invalidOrigin();
        }
        return scheme + "://" + uri.getHost() + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
    }

    private static BusinessRuleException invalidOrigin() {
        return new BusinessRuleException("backup.google-origin-invalid", "The portal address is not valid");
    }
}
