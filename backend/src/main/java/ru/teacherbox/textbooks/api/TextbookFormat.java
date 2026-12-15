package ru.teacherbox.textbooks.api;

/**
 * The file of a textbook: its pages can be cut out and rendered only for a PDF; an image is one page;
 * documents, audio and video have no pages to cut out or render.
 */
public enum TextbookFormat {
    IMAGE,
    PDF,
    DOCUMENT,
    AUDIO,
    VIDEO;

    /** Pages of the file can be cut out and shown as pictures. */
    public boolean paged() {
        return this == IMAGE || this == PDF;
    }
}
