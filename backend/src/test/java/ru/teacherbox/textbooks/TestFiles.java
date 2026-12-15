package ru.teacherbox.textbooks;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import javax.imageio.ImageIO;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;

/** Small real files for textbook tests. */
public final class TestFiles {

    private TestFiles() {
    }

    /** A PDF of empty A4 pages; the last page may be turned to landscape. */
    public static byte[] pdf(int pages) {
        try (PDDocument document = new PDDocument()) {
            for (int i = 0; i < pages; i++) {
                PDPage page = new PDPage(PDRectangle.A4);
                if (i == pages - 1 && pages > 2) {
                    page.setRotation(90);
                }
                document.addPage(page);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            document.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** A wide PDF page (an A3 spread): rendered narrower than 150 dpi would give. */
    public static byte[] widePdf() {
        try (PDDocument document = new PDDocument()) {
            document.addPage(new PDPage(new PDRectangle(PDRectangle.A3.getHeight() * 2, PDRectangle.A3.getWidth())));
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            document.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public static byte[] png() {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(4, 3, BufferedImage.TYPE_INT_RGB), "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** The start of a DOCX (a ZIP archive): enough for the type check. */
    public static byte[] docx() {
        return new byte[] {'P', 'K', 3, 4, 20, 0, 6, 0, 8, 0, 0, 0, 33, 0, 1, 2, 3};
    }

    /** The start of a DOC (an OLE compound file). */
    public static byte[] doc() {
        return new byte[] {(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A,
            (byte) 0xE1, 0, 0, 0, 0};
    }

    public static byte[] mp3() {
        return new byte[] {'I', 'D', '3', 3, 0, 0, 0, 0, 0, 0, (byte) 0xFF, (byte) 0xFB, (byte) 0x90, 0};
    }

    public static byte[] mp3Raw() {
        return new byte[] {(byte) 0xFF, (byte) 0xFB, (byte) 0x90, 0x00, 0x00};
    }

    public static byte[] wav() {
        return new byte[] {'R', 'I', 'F', 'F', 36, 0, 0, 0, 'W', 'A', 'V', 'E', 'f', 'm', 't', ' '};
    }

    public static byte[] ogg() {
        return oggPage(new byte[] {0x01, 'v', 'o', 'r', 'b', 'i', 's'});
    }

    public static byte[] ogv() {
        return oggPage(new byte[] {(byte) 0x80, 't', 'h', 'e', 'o', 'r', 'a'});
    }

    public static byte[] flac() {
        return new byte[] {'f', 'L', 'a', 'C', 0, 0, 0, 34};
    }

    public static byte[] aac() {
        return new byte[] {(byte) 0xFF, (byte) 0xF1, 0x50, (byte) 0x80, 0x02, 0x1F, (byte) 0xFC};
    }

    public static byte[] webm() {
        return new byte[] {
            0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, (byte) 0x9F,
            0x42, (byte) 0x86, (byte) 0x81, 0x01,
            0x42, (byte) 0xF7, (byte) 0x81, 0x01,
            0x42, (byte) 0xF2, (byte) 0x81, 0x04,
            0x42, (byte) 0xF3, (byte) 0x81, 0x08,
            0x42, (byte) 0x82, (byte) 0x84, 'w', 'e', 'b', 'm',
            0x42, (byte) 0x87, (byte) 0x81, 0x02,
            0x42, (byte) 0x85, (byte) 0x81, 0x02
        };
    }

    public static byte[] mkv() {
        return new byte[] {
            0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, (byte) 0xA3,
            0x42, (byte) 0x86, (byte) 0x81, 0x01,
            0x42, (byte) 0xF7, (byte) 0x81, 0x01,
            0x42, (byte) 0xF2, (byte) 0x81, 0x04,
            0x42, (byte) 0xF3, (byte) 0x81, 0x08,
            0x42, (byte) 0x82, (byte) 0x88, 'm', 'a', 't', 'r', 'o', 's', 'k', 'a',
            0x42, (byte) 0x87, (byte) 0x81, 0x02,
            0x42, (byte) 0x85, (byte) 0x81, 0x02
        };
    }

    public static byte[] m4a() {
        return ftyp("M4A ", "isom");
    }

    public static byte[] mp4() {
        return ftyp("isom", "mp41");
    }

    public static byte[] mov() {
        return ftyp("qt  ", "qt  ");
    }

    public static byte[] m4v() {
        return ftyp("M4V ", "mp42");
    }

    public static byte[] threegp() {
        return ftyp("3gp5", "isom");
    }

    public static byte[] avi() {
        return new byte[] {'R', 'I', 'F', 'F', 16, 0, 0, 0, 'A', 'V', 'I', ' ', 'L', 'I', 'S', 'T'};
    }

    public static byte[] mpg() {
        return new byte[] {0x00, 0x00, 0x01, (byte) 0xBA, 0x44, 0x00, 0x04, 0x00, 0x04, 0x01, 0x01, (byte) 0x89};
    }

    public static byte[] wmv() {
        return new byte[] {
            0x30, 0x26, (byte) 0xB2, 0x75, (byte) 0x8E, 0x66, (byte) 0xCF, 0x11,
            (byte) 0xA6, (byte) 0xD9, 0x00, (byte) 0xAA, 0x00, 0x62, (byte) 0xCE, 0x6C,
            0x20, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
        };
    }

    public static byte[] flv() {
        return new byte[] {'F', 'L', 'V', 0x01, 0x05, 0x00, 0x00, 0x00, 0x09};
    }

    public static byte[] ftyp(String major, String compatible) {
        byte[] out = new byte[20];
        out[3] = 20;
        out[4] = 'f';
        out[5] = 't';
        out[6] = 'y';
        out[7] = 'p';
        System.arraycopy(major.getBytes(java.nio.charset.StandardCharsets.US_ASCII), 0, out, 8, 4);
        System.arraycopy(compatible.getBytes(java.nio.charset.StandardCharsets.US_ASCII), 0, out, 16, 4);
        return out;
    }

    private static byte[] oggPage(byte[] packet) {
        byte[] out = new byte[28 + packet.length];
        out[0] = 'O';
        out[1] = 'g';
        out[2] = 'g';
        out[3] = 'S';
        out[26] = 1;
        out[27] = (byte) packet.length;
        System.arraycopy(packet, 0, out, 28, packet.length);
        return out;
    }
}
