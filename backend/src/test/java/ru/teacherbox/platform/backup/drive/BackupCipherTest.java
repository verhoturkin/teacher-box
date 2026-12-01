package ru.teacherbox.platform.backup.drive;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Base64;
import java.util.Random;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import ru.teacherbox.shared.error.BusinessRuleException;

/** Segmented AES-256-GCM of the Drive copies (ADR-0075 §4). */
class BackupCipherTest {

    private static final String KEY = Base64.getEncoder().encodeToString(new byte[32]);
    private static final String OTHER = Base64.getEncoder().encodeToString(filled(32, (byte) 7));
    private static final int SEGMENT = BackupCipher.SEGMENT;
    /** Header (23 bytes) and one sealed segment (64 KiB + 16-byte tag). */
    private static final int HEADER = 23;
    private static final int SEALED = SEGMENT + 16;

    private final BackupCipher cipher = BackupCipher.of(KEY);

    @ParameterizedTest
    @ValueSource(ints = {0, 1, SEGMENT - 1, SEGMENT, SEGMENT + 1, 3 * SEGMENT + 5})
    void roundTrips(int size) throws IOException {
        byte[] plain = random(size);
        byte[] sealed = encrypt(plain);

        assertThat(sealed).hasSize(HEADER + size + 16 * (size / SEGMENT + 1));
        assertThat(decrypt(cipher, sealed)).isEqualTo(plain);
    }

    @Test
    void everyCopyHasItsOwnNonces() throws IOException {
        byte[] plain = random(100);

        assertThat(encrypt(plain)).isNotEqualTo(encrypt(plain));
    }

    @Test
    void aChangedSegmentIsRefused() throws IOException {
        byte[] sealed = encrypt(random(2 * SEGMENT));
        sealed[HEADER + SEALED + 10] ^= 1;

        assertDamaged(sealed);
    }

    @Test
    void aChangedHeaderIsRefused() throws IOException {
        byte[] sealed = encrypt(random(10));
        sealed[HEADER - 1] ^= 1;

        assertDamaged(sealed);
    }

    @Test
    void reorderedSegmentsAreRefused() throws IOException {
        byte[] sealed = encrypt(random(2 * SEGMENT + 5));
        byte[] swapped = sealed.clone();
        System.arraycopy(sealed, HEADER, swapped, HEADER + SEALED, SEALED);
        System.arraycopy(sealed, HEADER + SEALED, swapped, HEADER, SEALED);

        assertDamaged(swapped);
    }

    @Test
    void aStreamCutAtASegmentEndIsRefused() throws IOException {
        byte[] sealed = encrypt(random(2 * SEGMENT + 5));

        assertDamaged(Arrays.copyOf(sealed, HEADER + SEALED));
        assertDamaged(Arrays.copyOf(sealed, sealed.length - 1));
        assertDamaged(Arrays.copyOf(sealed, 5));
    }

    @Test
    void dataAfterTheLastSegmentIsRefused() throws IOException {
        byte[] sealed = encrypt(random(10));

        assertDamaged(Arrays.copyOf(sealed, sealed.length + 1));
    }

    @Test
    void anotherKeyIsTold() throws IOException {
        byte[] sealed = encrypt(random(10));

        assertThat(BackupCipher.of(OTHER).id()).isNotEqualTo(cipher.id()).hasSize(16);
        assertThatThrownBy(() -> decrypt(BackupCipher.of(OTHER), sealed)).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("backup.wrong-key");
    }

    @Test
    void aKeyOfAnotherFormatIsRefusedWithoutShowingIt() {
        String shortKey = Base64.getEncoder().encodeToString(new byte[16]);

        for (String key : new String[] {"not base64 !", shortKey}) {
            assertThatThrownBy(() -> BackupCipher.of(key)).isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("openssl rand -base64 32").hasMessageNotContaining(key);
        }
        assertThat(cipher.toString()).doesNotContain(KEY).contains(cipher.id());
    }

    private void assertDamaged(byte[] sealed) {
        assertThatThrownBy(() -> decrypt(cipher, sealed)).isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("backup.damaged");
    }

    private byte[] encrypt(byte[] plain) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        cipher.encrypt(new ByteArrayInputStream(plain), out);
        return out.toByteArray();
    }

    private static byte[] decrypt(BackupCipher cipher, byte[] sealed) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        cipher.decrypt(new ByteArrayInputStream(sealed), out);
        return out.toByteArray();
    }

    private static byte[] random(int size) {
        byte[] bytes = new byte[size];
        new Random(size).nextBytes(bytes);
        return bytes;
    }

    private static byte[] filled(int size, byte value) {
        byte[] bytes = new byte[size];
        Arrays.fill(bytes, value);
        return bytes;
    }
}
