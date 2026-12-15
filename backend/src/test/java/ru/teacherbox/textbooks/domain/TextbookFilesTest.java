package ru.teacherbox.textbooks.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.textbooks.TestFiles;
import ru.teacherbox.textbooks.api.TextbookFormat;
import ru.teacherbox.textbooks.domain.TextbookFiles.FileType;

class TextbookFilesTest {

    @Test
    void detectsAudioFormatsByMagicBytes() {
        assertThat(TextbookFiles.typeOf("track.mp3", TestFiles.mp3()))
                .isEqualTo(new FileType("audio/mpeg", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("raw.mp3", TestFiles.mp3Raw()))
                .isEqualTo(new FileType("audio/mpeg", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("sound.wav", TestFiles.wav()))
                .isEqualTo(new FileType("audio/wav", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("voice.ogg", TestFiles.ogg()))
                .isEqualTo(new FileType("audio/ogg", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("lossless.flac", TestFiles.flac()))
                .isEqualTo(new FileType("audio/flac", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("voice.aac", TestFiles.aac()))
                .isEqualTo(new FileType("audio/aac", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("voice.m4a", TestFiles.m4a()))
                .isEqualTo(new FileType("audio/mp4", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("voice.wma", TestFiles.wmv()))
                .isEqualTo(new FileType("audio/x-ms-wma", TextbookFormat.AUDIO));
    }

    @Test
    void detectsModernAndLegacyVideoFormatsByMagicBytes() {
        assertThat(TextbookFiles.typeOf("lesson.mp4", TestFiles.mp4()))
                .isEqualTo(new FileType("video/mp4", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("lesson.webm", TestFiles.webm()))
                .isEqualTo(new FileType("video/webm", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("clip.mov", TestFiles.mov()))
                .isEqualTo(new FileType("video/quicktime", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("clip.m4v", TestFiles.m4v()))
                .isEqualTo(new FileType("video/mp4", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("mobile.3gp", TestFiles.threegp()))
                .isEqualTo(new FileType("video/3gpp", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("old.avi", TestFiles.avi()))
                .isEqualTo(new FileType("video/x-msvideo", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("old.mpg", TestFiles.mpg()))
                .isEqualTo(new FileType("video/mpeg", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("old.mpeg", new byte[] {0x00, 0x00, 0x01, (byte) 0xB3, 0x10, 0x20}))
                .isEqualTo(new FileType("video/mpeg", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("old.wmv", TestFiles.wmv()))
                .isEqualTo(new FileType("video/x-ms-wmv", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("old.flv", TestFiles.flv()))
                .isEqualTo(new FileType("video/x-flv", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("film.mkv", TestFiles.mkv()))
                .isEqualTo(new FileType("video/x-matroska", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("clip.ogv", TestFiles.ogv()))
                .isEqualTo(new FileType("video/ogg", TextbookFormat.VIDEO));
    }

    @Test
    void disambiguatesSharedContainersUsingBrandsCodecsAndHints() {
        assertThat(TextbookFiles.typeOf("audio.webm", TestFiles.webm(), "audio/webm;codecs=opus"))
                .isEqualTo(new FileType("audio/webm", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("audio.weba", TestFiles.webm(), null))
                .isEqualTo(new FileType("audio/webm", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("video.webm", TestFiles.webm(), "video/webm"))
                .isEqualTo(new FileType("video/webm", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("audio.mka", TestFiles.mkv(), null))
                .isEqualTo(new FileType("audio/x-matroska", TextbookFormat.AUDIO));

        assertThat(TextbookFiles.typeOf("audio.m4a", TestFiles.ftyp("isom", "M4A "), null))
                .isEqualTo(new FileType("audio/mp4", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("audio.m4a", TestFiles.ftyp("mp42", "isom"), null))
                .isEqualTo(new FileType("audio/mp4", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("track.mp4", TestFiles.ftyp("M4A ", "isom"), "video/mp4"))
                .isEqualTo(new FileType("audio/mp4", TextbookFormat.AUDIO));
        assertThat(TextbookFiles.typeOf("wrong.ogg", TestFiles.ogv(), "audio/ogg"))
                .as("Theora codec in Ogg wins over extension and client hint")
                .isEqualTo(new FileType("video/ogg", TextbookFormat.VIDEO));
        assertThat(TextbookFiles.typeOf("wrong.ogv", TestFiles.ogg(), "video/ogg"))
                .as("Vorbis codec in Ogg wins over extension and client hint")
                .isEqualTo(new FileType("audio/ogg", TextbookFormat.AUDIO));
    }

    @Test
    void rejectsSpoofedExtensionsAndUnsupportedContainers() {
        byte[] svg = "<svg xmlns='http://www.w3.org/2000/svg'/>".getBytes(StandardCharsets.UTF_8);
        assertRejected("bad.mp3", svg, "audio/mpeg");
        assertRejected("bad.mp4", "<html/>".getBytes(StandardCharsets.UTF_8), "video/mp4");
        assertRejected("photo.heic", TestFiles.ftyp("heic", "mif1"), "image/heic");
        assertRejected("unknown.ebml", new byte[] {0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, (byte) 0x80}, "video/webm");
        assertRejected("text.mp4", "abcdftypisom".getBytes(StandardCharsets.US_ASCII), "video/mp4");
        assertRejected("bad.aac", new byte[] {(byte) 0xFF, (byte) 0xF1, 0x3C, 0x00}, "audio/aac");
    }

    private static void assertRejected(String filename, byte[] head, String clientContentType) {
        assertThatThrownBy(() -> TextbookFiles.typeOf(filename, head, clientContentType))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("code", "textbooks.file-type-not-allowed");
    }
}
