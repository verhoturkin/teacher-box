package ru.teacherbox.textbooks.web;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourceRegion;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MultipartFile;
import ru.teacherbox.textbooks.api.TextbookContent;
import ru.teacherbox.textbooks.application.TextbookService.Cover;
import ru.teacherbox.textbooks.application.TextbookService.PagePicture;
import ru.teacherbox.textbooks.application.TextbookService.Upload;

/** Conversions between HTTP and the files of textbooks. */
final class TextbookResponses {

    private TextbookResponses() {
    }

    /** Always a download (never rendered inline), with the type found on upload and sniffing disabled. */
    static ResponseEntity<Resource> download(TextbookContent file) {
        return response(HttpStatus.OK, file)
                .contentLength(file.size())
                .body(file.content());
    }

    /** Byte-range response (206 Partial Content or 416 Range Not Satisfiable) for streaming textbook files. */
    static ResponseEntity<ResourceRegion> downloadRange(TextbookContent file, String rangeHeader) {
        ResourceRegion region;
        try {
            List<HttpRange> ranges = HttpRange.parseRanges(rangeHeader);
            if (ranges.isEmpty() || file.size() <= 0) {
                return unsatisfiable(file.size());
            }
            region = ranges.getFirst().toResourceRegion(file.content());
        } catch (IllegalArgumentException e) {
            return unsatisfiable(file.size());
        }
        return response(HttpStatus.PARTIAL_CONTENT, file).body(region);
    }

    private static ResponseEntity.BodyBuilder response(HttpStatus status, TextbookContent file) {
        return commonHeaders(ResponseEntity.status(status))
                .contentType(MediaType.parseMediaType(file.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(file.filename(), StandardCharsets.UTF_8).build().toString());
    }

    private static ResponseEntity<ResourceRegion> unsatisfiable(long size) {
        return commonHeaders(ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE))
                .header(HttpHeaders.CONTENT_RANGE, "bytes */" + size)
                .build();
    }

    private static ResponseEntity.BodyBuilder commonHeaders(ResponseEntity.BodyBuilder builder) {
        return builder
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore());
    }

    /** A page picture for a board; the browser keeps it for a few minutes. */
    static ResponseEntity<Resource> picture(PagePicture page) {
        return picture(page.contentType(), page.content());
    }

    /** A cover is shown in a list: the browser keeps it for a few minutes. */
    static ResponseEntity<Resource> cover(Cover cover) {
        return picture(cover.contentType(), cover.content());
    }

    private static ResponseEntity<Resource> picture(String contentType, Resource content) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePrivate())
                .body(content);
    }

    static Upload upload(MultipartFile file) {
        return new Upload(file.getOriginalFilename(), file.getContentType(), file.getSize(), file);
    }
}
