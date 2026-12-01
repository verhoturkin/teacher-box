package ru.teacherbox.notifications.persistence;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ru.teacherbox.notifications.domain.InboxNotification;
import ru.teacherbox.shared.persistence.RecordRowMapper;

@Repository
public class InboxRepository {

    private static final String SELECT = """
            select id, recipient_id, kind, title, body, link, created_at, read_at from notifications.inbox
            """;

    private final JdbcClient jdbc;

    public InboxRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(InboxNotification notification) {
        jdbc.sql("""
                insert into notifications.inbox (id, recipient_id, kind, title, body, link, created_at, read_at)
                values (:id, :recipientId, :kind, :title, :body, :link, :createdAt, :readAt)
                """)
                .param("id", notification.id())
                .param("recipientId", notification.recipientId())
                .param("kind", notification.kind().name())
                .param("title", notification.title())
                .param("body", notification.body())
                .param("link", notification.link())
                .param("createdAt", notification.createdAt())
                .param("readAt", notification.readAt())
                .update();
    }

    public Optional<InboxNotification> findById(UUID id) {
        return jdbc.sql(SELECT + " where id = :id").param("id", id).query(RecordRowMapper.of(InboxNotification.class)).optional();
    }

    /** Newest first. */
    public List<InboxNotification> findPage(UUID recipientId, int offset, int limit) {
        return findPage(recipientId, null, offset, limit);
    }

    /**
     * Newest first.
     *
     * @param read {@code true} — only read ones, {@code false} — only unread ones, {@code null} — all
     */
    public List<InboxNotification> findPage(UUID recipientId, Boolean read, int offset, int limit) {
        return jdbc.sql(SELECT + " where recipient_id = :recipientId" + readFilter(read)
                + " order by created_at desc, id desc offset :offset rows fetch next :limit rows only")
                .param("recipientId", recipientId)
                .param("offset", offset)
                .param("limit", limit)
                .query(RecordRowMapper.of(InboxNotification.class))
                .list();
    }

    public long count(UUID recipientId) {
        return count(recipientId, null);
    }

    /** @param read as in {@link #findPage(UUID, Boolean, int, int)} */
    public long count(UUID recipientId, Boolean read) {
        return jdbc.sql("select count(*) from notifications.inbox where recipient_id = :recipientId" + readFilter(read))
                .param("recipientId", recipientId)
                .query(Long.class)
                .single();
    }

    public long countUnread(UUID recipientId) {
        return jdbc.sql("""
                select count(*) from notifications.inbox where recipient_id = :recipientId and read_at is null
                """)
                .param("recipientId", recipientId)
                .query(Long.class)
                .single();
    }

    /** @return {@code true} if the notification was unread */
    public boolean markRead(UUID id, Instant now) {
        return jdbc.sql("update notifications.inbox set read_at = :now where id = :id and read_at is null")
                .param("id", id)
                .param("now", now)
                .update() == 1;
    }

    /** @return number of notifications marked as read */
    public int markAllRead(UUID recipientId, Instant now) {
        return jdbc.sql("""
                update notifications.inbox set read_at = :now where recipient_id = :recipientId and read_at is null
                """)
                .param("recipientId", recipientId)
                .param("now", now)
                .update();
    }

    private static String readFilter(Boolean read) {
        if (read == null) {
            return "";
        }
        return read ? " and read_at is not null" : " and read_at is null";
    }

    /** Deletes the notices read before the cutoff together with their deliveries (the FK). */
    public int deleteReadBefore(Instant cutoff) {
        jdbc.sql("""
                delete from notifications.deliveries where notification_id in (
                    select id from notifications.inbox where read_at < :cutoff)
                """).param("cutoff", cutoff).update();
        return jdbc.sql("delete from notifications.inbox where read_at < :cutoff").param("cutoff", cutoff).update();
    }
}
