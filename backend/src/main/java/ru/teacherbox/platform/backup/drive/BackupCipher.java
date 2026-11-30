package ru.teacherbox.platform.backup.drive;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import ru.teacherbox.shared.error.BusinessRuleException;

/**
 * Encryption of what leaves the server for Google Drive (ADR-0075 §4): AES-256-GCM in segments of
 * {@value #SEGMENT} bytes of plain text, each with its own tag. The header is {@code TBXENC01}, the key id and
 * a random 7-byte nonce prefix; a segment's nonce is the prefix, its number (4 bytes) and a last-segment flag
 * (1 byte), and the header is the AAD of every segment: segments cannot be reordered, cut off or moved
 * between files, and only one segment is in memory. The last segment is always shorter than {@value #SEGMENT}
 * (possibly empty), so a stream cut at a segment boundary is noticed.
 */
final class BackupCipher {

    static final int SEGMENT = 64 * 1024;
    private static final byte[] MAGIC = "TBXENC01".getBytes(StandardCharsets.US_ASCII);
    private static final int ID = 8;
    private static final int PREFIX = 7;
    private static final int HEADER = MAGIC.length + ID + PREFIX;
    private static final int TAG = 16;
    private static final String INVALID_KEY =
            "TEACHERBOX_BACKUP_KEY must be 32 bytes in base64: generate one with openssl rand -base64 32";

    private final SecretKeySpec key;
    private final byte[] id;
    private final SecureRandom random = new SecureRandom();

    private BackupCipher(byte[] key) {
        this.key = new SecretKeySpec(key, "AES");
        this.id = keyId(key);
    }

    /**
     * @param base64 {@code TEACHERBOX_BACKUP_KEY}
     * @throws IllegalArgumentException if it is not 32 bytes in base64; the message never holds the value
     */
    static BackupCipher of(String base64) {
        byte[] key;
        try {
            key = Base64.getDecoder().decode(base64.strip());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException(INVALID_KEY);
        }
        if (key.length != 32) {
            throw new IllegalArgumentException(INVALID_KEY);
        }
        return new BackupCipher(key);
    }

    /** The key id in hex: part of the blob names in the Drive; tells a wrong key without decrypting. */
    String id() {
        return HexFormat.of().formatHex(id);
    }

    void encrypt(InputStream in, OutputStream out) throws IOException {
        byte[] header = new byte[HEADER];
        System.arraycopy(MAGIC, 0, header, 0, MAGIC.length);
        System.arraycopy(id, 0, header, MAGIC.length, ID);
        byte[] prefix = new byte[PREFIX];
        random.nextBytes(prefix);
        System.arraycopy(prefix, 0, header, MAGIC.length + ID, PREFIX);
        out.write(header);
        for (int segment = 0; ; segment++) {
            byte[] plain = in.readNBytes(SEGMENT);
            boolean last = plain.length < SEGMENT;
            out.write(seal(Cipher.ENCRYPT_MODE, header, segment, last, plain));
            if (last) {
                return;
            }
        }
    }

    /**
     * @throws BusinessRuleException {@code backup.wrong-key} for a file of another key, {@code backup.damaged}
     *                               for a changed, reordered, cut off or extended one
     */
    void decrypt(InputStream in, OutputStream out) throws IOException {
        byte[] header = in.readNBytes(HEADER);
        if (header.length < HEADER || !Arrays.equals(header, 0, MAGIC.length, MAGIC, 0, MAGIC.length)) {
            throw damaged("not an encrypted backup");
        }
        if (!Arrays.equals(header, MAGIC.length, MAGIC.length + ID, id, 0, ID)) {
            throw new BusinessRuleException("backup.wrong-key", "The copy was encrypted with another backup key");
        }
        for (int segment = 0; ; segment++) {
            byte[] sealed = in.readNBytes(SEGMENT + TAG);
            if (sealed.length < SEGMENT + TAG) {
                out.write(seal(Cipher.DECRYPT_MODE, header, segment, true, sealed));
                if (in.read() != -1) {
                    throw damaged("data after the last segment");
                }
                return;
            }
            out.write(seal(Cipher.DECRYPT_MODE, header, segment, false, sealed));
        }
    }

    /** Encrypts or decrypts one segment. */
    private byte[] seal(int mode, byte[] header, int segment, boolean last, byte[] data) {
        if (segment < 0) {
            throw new IllegalStateException("Too many segments");
        }
        byte[] nonce = ByteBuffer.allocate(PREFIX + 5).put(header, MAGIC.length + ID, PREFIX).putInt(segment)
                .put((byte) (last ? 1 : 0)).array();
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, key, new GCMParameterSpec(TAG * 8, nonce));
            cipher.updateAAD(header);
            return cipher.doFinal(data);
        } catch (AEADBadTagException e) {
            throw damaged("segment " + segment + " fails its tag");
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] keyId(byte[] key) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return Arrays.copyOf(mac.doFinal("teacherbox-backup-key-id".getBytes(StandardCharsets.US_ASCII)), ID);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static BusinessRuleException damaged(String reason) {
        return new BusinessRuleException("backup.damaged", "The encrypted copy is damaged: " + reason);
    }

    @Override
    public String toString() {
        return "BackupCipher[" + id() + "]";
    }
}
