package ru.teacherbox.textbooks.web;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.support.ResourceRegion;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import ru.teacherbox.textbooks.api.TextbookContent;

class TextbookResponsesTest {

    @Test
    void rangeRequestAgainstAnEmptyFileIsUnsatisfiable() {
        TextbookContent empty = new TextbookContent("empty.pdf", "application/pdf", 0, new ByteArrayResource(new byte[0]));

        ResponseEntity<ResourceRegion> response = TextbookResponses.downloadRange(empty, "bytes=0-1");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_RANGE)).isEqualTo("bytes */0");
        assertThat(response.getHeaders().getFirst(HttpHeaders.ACCEPT_RANGES)).isEqualTo("bytes");
        assertThat(response.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
    }
}
