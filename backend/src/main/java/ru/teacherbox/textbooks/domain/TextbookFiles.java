package ru.teacherbox.textbooks.domain;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import ru.teacherbox.shared.error.BusinessRuleException;
import ru.teacherbox.textbooks.api.TextbookFormat;

/**
 * Which files a textbook takes: png, jpeg, webp, gif, PDF, DOC, DOCX, audio and video — never SVG (it can carry
 * scripts). The type is found by the first bytes of the file; Word files must also have their extension, and shared
 * audio/video containers use brands, codec headers, extensions and client content-type hints only after magic bytes
 * confirm the container.
 */
public final class TextbookFiles {

    /** Bytes {@link #typeOf} looks at. */
    public static final int HEAD = 128;
    public static final int MAX_FILENAME = 255;

    /** A recognised file. */
    public record FileType(String contentType, TextbookFormat format) {
    }

    private static final FileType PNG = new FileType("image/png", TextbookFormat.IMAGE);
    private static final FileType JPEG = new FileType("image/jpeg", TextbookFormat.IMAGE);
    private static final FileType GIF = new FileType("image/gif", TextbookFormat.IMAGE);
    private static final FileType WEBP = new FileType("image/webp", TextbookFormat.IMAGE);
    private static final FileType PDF = new FileType("application/pdf", TextbookFormat.PDF);
    private static final FileType DOC = new FileType("application/msword", TextbookFormat.DOCUMENT);
    private static final FileType DOCX = new FileType(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document", TextbookFormat.DOCUMENT);

    private static final FileType AUDIO_MP3 = new FileType("audio/mpeg", TextbookFormat.AUDIO);
    private static final FileType AUDIO_WAV = new FileType("audio/wav", TextbookFormat.AUDIO);
    private static final FileType AUDIO_OGG = new FileType("audio/ogg", TextbookFormat.AUDIO);
    private static final FileType AUDIO_WEBM = new FileType("audio/webm", TextbookFormat.AUDIO);
    private static final FileType AUDIO_MP4 = new FileType("audio/mp4", TextbookFormat.AUDIO);
    private static final FileType AUDIO_AAC = new FileType("audio/aac", TextbookFormat.AUDIO);
    private static final FileType AUDIO_FLAC = new FileType("audio/flac", TextbookFormat.AUDIO);
    private static final FileType AUDIO_WMA = new FileType("audio/x-ms-wma", TextbookFormat.AUDIO);
    private static final FileType AUDIO_MATROSKA = new FileType("audio/x-matroska", TextbookFormat.AUDIO);

    private static final FileType VIDEO_MP4 = new FileType("video/mp4", TextbookFormat.VIDEO);
    private static final FileType VIDEO_WEBM = new FileType("video/webm", TextbookFormat.VIDEO);
    private static final FileType VIDEO_QUICKTIME = new FileType("video/quicktime", TextbookFormat.VIDEO);
    private static final FileType VIDEO_OGG = new FileType("video/ogg", TextbookFormat.VIDEO);
    private static final FileType VIDEO_AVI = new FileType("video/x-msvideo", TextbookFormat.VIDEO);
    private static final FileType VIDEO_MPEG = new FileType("video/mpeg", TextbookFormat.VIDEO);
    private static final FileType VIDEO_WMV = new FileType("video/x-ms-wmv", TextbookFormat.VIDEO);
    private static final FileType VIDEO_FLV = new FileType("video/x-flv", TextbookFormat.VIDEO);
    private static final FileType VIDEO_MATROSKA = new FileType("video/x-matroska", TextbookFormat.VIDEO);
    private static final FileType VIDEO_3GPP = new FileType("video/3gpp", TextbookFormat.VIDEO);

    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G'};
    private static final byte[] JPEG_MAGIC = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    private static final byte[] OLE_MAGIC = {(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1,
            0x1A, (byte) 0xE1};
    private static final byte[] ZIP_MAGIC = {'P', 'K', 3, 4};
    private static final byte[] EBML_MAGIC = {0x1A, 0x45, (byte) 0xDF, (byte) 0xA3};
    private static final byte[] MPEG_PS_MAGIC = {0x00, 0x00, 0x01, (byte) 0xBA};
    private static final byte[] MPEG_ES_MAGIC = {0x00, 0x00, 0x01, (byte) 0xB3};
    private static final byte[] FLV_MAGIC = {'F', 'L', 'V', 0x01};
    private static final byte[] ASF_MAGIC = {0x30, 0x26, (byte) 0xB2, 0x75, (byte) 0x8E, 0x66, (byte) 0xCF, 0x11,
            (byte) 0xA6, (byte) 0xD9, 0x00, (byte) 0xAA, 0x00, 0x62, (byte) 0xCE, 0x6C};

    private static final byte[] OGG_THEORA = {(byte) 0x80, 't', 'h', 'e', 'o', 'r', 'a'};
    private static final byte[] OGG_VORBIS = {0x01, 'v', 'o', 'r', 'b', 'i', 's'};
    private static final byte[] OGG_FLAC = {0x7F, 'F', 'L', 'A', 'C'};

    private static final Set<String> MP4_BRANDS = Set.of("isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41",
            "mp42", "avc1", "hvc1", "hev1", "dash", "f4v ", "MSNV", "NDAS", "NDSC", "NDSH", "NDSM", "NDSP",
            "NDSS", "NDXC", "NDXH", "NDXM", "NDXP", "NDXS");

    private TextbookFiles() {
    }

    /**
     * @param filename the cleaned name of the file
     * @param head     the first {@link #HEAD} bytes of the file (fewer when it is shorter)
     * @throws BusinessRuleException {@code textbooks.file-type-not-allowed} for any other file
     */
    public static FileType typeOf(String filename, byte[] head) {
        return typeOf(filename, head, null);
    }

    /**
     * @param filename          the cleaned name of the file
     * @param head              the first {@link #HEAD} bytes of the file (fewer when it is shorter)
     * @param clientContentType optional MIME type hint from the upload, used only to disambiguate valid shared
     *                          audio/video containers
     * @throws BusinessRuleException {@code textbooks.file-type-not-allowed} for any other file
     */
    public static FileType typeOf(String filename, byte[] head, @Nullable String clientContentType) {
        String extension = extension(filename);
        FileType basic = detectDocumentOrImage(extension, head);
        if (basic != null) {
            return basic;
        }
        FileType media = detectMedia(extension, head, clientContentType);
        if (media != null) {
            return media;
        }
        throw new BusinessRuleException("textbooks.file-type-not-allowed",
                "Only images (png, jpeg, webp, gif), PDF, DOC, DOCX, audio and video");
    }

    /** @throws BusinessRuleException {@code textbooks.file-empty} for an empty file */
    public static void checkSize(long size) {
        if (size <= 0) {
            throw new BusinessRuleException("textbooks.file-empty", "The file is empty");
        }
    }

    /** File name without path parts and control characters, at most {@link #MAX_FILENAME} characters. */
    public static String cleanFilename(@Nullable String original) {
        String name = original == null ? "" : original.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("\\p{Cntrl}", "").strip();
        if (name.isEmpty() || name.equals(".") || name.equals("..")) {
            return "file";
        }
        if (name.length() > MAX_FILENAME) {
            int dot = name.lastIndexOf('.');
            String extension = dot < 0 || name.length() - dot > 10 ? "" : name.substring(dot);
            name = name.substring(0, MAX_FILENAME - extension.length()) + extension;
        }
        return name;
    }

    private static @Nullable FileType detectDocumentOrImage(String extension, byte[] head) {
        if (startsWith(head, 0, PNG_MAGIC)) {
            return PNG;
        }
        if (startsWith(head, 0, JPEG_MAGIC)) {
            return JPEG;
        }
        if (startsWith(head, 0, ascii("GIF8"))) {
            return GIF;
        }
        if (startsWith(head, 0, ascii("RIFF")) && startsWith(head, 8, ascii("WEBP"))) {
            return WEBP;
        }
        if (startsWith(head, 0, ascii("%PDF-"))) {
            return PDF;
        }
        if (extension.equals("doc") && startsWith(head, 0, OLE_MAGIC)) {
            return DOC;
        }
        if (extension.equals("docx") && startsWith(head, 0, ZIP_MAGIC)) {
            return DOCX;
        }
        return null;
    }

    private static @Nullable FileType detectMedia(String extension, byte[] head, @Nullable String clientContentType) {
        if (startsWith(head, 0, ascii("RIFF"))) {
            if (startsWith(head, 8, ascii("WAVE"))) {
                return AUDIO_WAV;
            }
            if (startsWith(head, 8, ascii("AVI "))) {
                return VIDEO_AVI;
            }
        }
        if (startsWith(head, 0, ascii("fLaC"))) {
            return AUDIO_FLAC;
        }
        if (startsWith(head, 0, ascii("OggS")) && (head.length < 5 || head[4] == 0)) {
            return detectOgg(extension, head, clientContentType);
        }
        if (startsWith(head, 0, EBML_MAGIC)) {
            return detectEbml(extension, head, clientContentType);
        }
        if (head.length >= 12 && startsWith(head, 4, ascii("ftyp"))) {
            return detectIsoBmff(extension, head, clientContentType);
        }
        if (isId3v2(head)) {
            return extension.equals("aac") ? AUDIO_AAC : AUDIO_MP3;
        }
        if (isAdtsAac(head)) {
            return AUDIO_AAC;
        }
        if (isMp3Frame(head)) {
            return AUDIO_MP3;
        }
        if (startsWith(head, 0, MPEG_PS_MAGIC) || startsWith(head, 0, MPEG_ES_MAGIC)) {
            return VIDEO_MPEG;
        }
        if (startsWith(head, 0, FLV_MAGIC) && (head.length < 5 || (head[4] & 0xFA) == 0)) {
            return VIDEO_FLV;
        }
        if (startsWith(head, 0, ASF_MAGIC)) {
            return extension.equals("wma") || isAudioHint(clientContentType) ? AUDIO_WMA : VIDEO_WMV;
        }
        return null;
    }

    private static FileType detectOgg(String extension, byte[] head, @Nullable String clientContentType) {
        if (head.length >= 28) {
            int segments = head[26] & 0xFF;
            int packetOffset = 27 + segments;
            if (packetOffset < head.length) {
                if (startsWith(head, packetOffset, OGG_THEORA)) {
                    return VIDEO_OGG;
                }
                if (startsWith(head, packetOffset, OGG_VORBIS)
                        || startsWith(head, packetOffset, ascii("OpusHead"))
                        || startsWith(head, packetOffset, OGG_FLAC)
                        || startsWith(head, packetOffset, ascii("Speex  "))) {
                    return AUDIO_OGG;
                }
            }
        }
        if (extension.equals("ogv") || extension.equals("ogm") || isVideoHint(clientContentType)) {
            return VIDEO_OGG;
        }
        return AUDIO_OGG;
    }

    private static @Nullable FileType detectEbml(String extension, byte[] head, @Nullable String clientContentType) {
        String docType = ebmlDocType(head);
        if ("webm".equals(docType)) {
            return extension.equals("weba") || isAudioHint(clientContentType) ? AUDIO_WEBM : VIDEO_WEBM;
        }
        if ("matroska".equals(docType)) {
            return extension.equals("mka") || isAudioHint(clientContentType) ? AUDIO_MATROSKA : VIDEO_MATROSKA;
        }
        return null;
    }

    private static @Nullable FileType detectIsoBmff(String extension, byte[] head,
            @Nullable String clientContentType) {
        int boxSize = ((head[0] & 0xFF) << 24) | ((head[1] & 0xFF) << 16)
                | ((head[2] & 0xFF) << 8) | (head[3] & 0xFF);
        if (boxSize < 12 || boxSize > 4096) {
            return null;
        }
        String major = ascii4(head, 8);
        if (major.equals("M4A ") || major.equals("M4B ") || major.equals("M4P ")) {
            return AUDIO_MP4;
        }
        if (major.equals("M4V ")) {
            return VIDEO_MP4;
        }
        if (major.equals("qt  ")) {
            return VIDEO_QUICKTIME;
        }
        if (major.startsWith("3gp") || major.startsWith("3g2")) {
            return VIDEO_3GPP;
        }
        if (!MP4_BRANDS.contains(major)) {
            return null;
        }
        int limit = Math.min(boxSize, head.length);
        for (int offset = 16; offset + 4 <= limit; offset += 4) {
            String compatible = ascii4(head, offset);
            if (compatible.equals("M4A ") || compatible.equals("M4B ") || compatible.equals("M4P ")) {
                return AUDIO_MP4;
            }
            if (compatible.equals("qt  ")) {
                return VIDEO_QUICKTIME;
            }
            if (compatible.equals("M4V ")) {
                return VIDEO_MP4;
            }
        }
        if (extension.equals("m4a") || extension.equals("m4b") || isAudioHint(clientContentType)) {
            return AUDIO_MP4;
        }
        return VIDEO_MP4;
    }

    private static @Nullable String ebmlDocType(byte[] head) {
        if (head.length < 6) {
            return null;
        }
        int pos = 4;
        int headerSizeWidth = vintWidth(head[pos]);
        if (headerSizeWidth <= 0 || pos + headerSizeWidth > head.length) {
            return null;
        }
        long headerSize = readVint(head, pos, headerSizeWidth, true);
        pos += headerSizeWidth;
        int limit = headerSize < 0 ? head.length : (int) Math.min(head.length, pos + headerSize);
        while (pos < limit) {
            int idWidth = vintWidth(head[pos]);
            if (idWidth <= 0 || pos + idWidth >= limit) {
                return null;
            }
            boolean isDocType = idWidth == 2 && head[pos] == 0x42 && (head[pos + 1] & 0xFF) == 0x82;
            pos += idWidth;
            int sizeWidth = vintWidth(head[pos]);
            if (sizeWidth <= 0 || pos + sizeWidth > limit) {
                return null;
            }
            long size = readVint(head, pos, sizeWidth, true);
            pos += sizeWidth;
            if (size < 0 || pos + size > head.length) {
                return null;
            }
            if (isDocType) {
                return size <= 32 ? new String(head, pos, (int) size, StandardCharsets.US_ASCII) : null;
            }
            pos += (int) size;
        }
        return null;
    }

    private static int vintWidth(byte first) {
        int b = first & 0xFF;
        if (b == 0) {
            return -1;
        }
        return Integer.numberOfLeadingZeros(b) - 23;
    }

    private static long readVint(byte[] head, int offset, int width, boolean maskMarker) {
        long value = head[offset] & 0xFF;
        long allOnes = (1L << (7 * width)) - 1;
        if (maskMarker) {
            value &= (0xFFL >>> width);
        }
        for (int i = 1; i < width; i++) {
            value = (value << 8) | (head[offset + i] & 0xFF);
        }
        return maskMarker && value == allOnes ? -1 : value;
    }

    private static boolean isId3v2(byte[] head) {
        if (head.length < 4 || head[0] != 'I' || head[1] != 'D' || head[2] != '3') {
            return false;
        }
        int major = head[3] & 0xFF;
        if (major < 2 || major > 4) {
            return false;
        }
        if (head.length >= 10) {
            return (head[6] & 0x80) == 0 && (head[7] & 0x80) == 0
                    && (head[8] & 0x80) == 0 && (head[9] & 0x80) == 0;
        }
        return true;
    }

    private static boolean isAdtsAac(byte[] head) {
        return head.length >= 4
                && (head[0] & 0xFF) == 0xFF
                && (head[1] & 0xF6) == 0xF0
                && (head[2] & 0x3C) != 0x3C;
    }

    private static boolean isMp3Frame(byte[] head) {
        return head.length >= 3
                && (head[0] & 0xFF) == 0xFF
                && (head[1] & 0xE0) == 0xE0
                && (head[1] & 0x18) != 0x08
                && (head[1] & 0x06) != 0x00
                && (head[2] & 0xF0) != 0xF0
                && (head[2] & 0x0C) != 0x0C;
    }

    private static boolean isAudioHint(@Nullable String contentType) {
        return contentType != null && contentType.toLowerCase(Locale.ROOT).strip().startsWith("audio/");
    }

    private static boolean isVideoHint(@Nullable String contentType) {
        return contentType != null && contentType.toLowerCase(Locale.ROOT).strip().startsWith("video/");
    }

    private static String ascii4(byte[] head, int offset) {
        return new String(head, offset, 4, StandardCharsets.US_ASCII);
    }

    private static String extension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot < 0 ? "" : filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    private static boolean startsWith(byte[] head, int offset, byte[] magic) {
        return head.length >= offset + magic.length
                && Arrays.equals(head, offset, offset + magic.length, magic, 0, magic.length);
    }
}
