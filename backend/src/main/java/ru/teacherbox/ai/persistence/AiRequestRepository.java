package ru.teacherbox.ai.persistence;

import java.sql.ResultSet;
import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import ru.teacherbox.ai.domain.AiFeature;
import ru.teacherbox.ai.domain.AiRequest;
import ru.teacherbox.shared.persistence.RecordRowMapper;

@Repository
public class AiRequestRepository {

    /** Requests and tokens of one feature in a period. */
    public record FeatureTotals(long requests, long inputTokens, long outputTokens) {
    }

    /**
     * Totals of one model; requests logged before models had ids are grouped by the provider and the model they
     * answered with.
     *
     * @param model a model id the provider answered with (the greatest, when it answered with several)
     */
    public record ModelTotals(@Nullable UUID modelId, String provider, String model, long requests, long inputTokens,
            long outputTokens) {
    }

    /** The log plus the totals of the months removed from it (ADR-0074), a folded month at its first instant. */
    private static final String USAGE = """
            (select feature, provider, model, model_id, 1 as requests, input_tokens, output_tokens, created_at
                from ai.requests
            union all
            select feature, provider, model, model_id, requests, input_tokens, output_tokens, month_start
                from ai.usage_months) logged
            """;

    private final JdbcClient jdbc;

    public AiRequestRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(AiRequest request) {
        jdbc.sql("""
                insert into ai.requests (id, feature, provider, model, model_id, status, input_tokens, output_tokens,
                    duration_ms, error, created_at)
                values (:id, :feature, :provider, :model, :modelId, :status, :inputTokens, :outputTokens, :durationMs,
                    :error, :createdAt)
                """)
                .param("id", request.id())
                .param("feature", request.feature().name())
                .param("provider", request.provider())
                .param("model", request.model())
                .param("modelId", request.modelId())
                .param("status", request.status().name())
                .param("inputTokens", request.inputTokens())
                .param("outputTokens", request.outputTokens())
                .param("durationMs", request.durationMs())
                .param("error", request.error())
                .param("createdAt", request.createdAt())
                .update();
    }

    /** Input plus output tokens of requests in {@code [from, to)}. */
    public long totalTokens(Instant from, Instant to) {
        return jdbc.sql("""
                select coalesce(sum(input_tokens + output_tokens), 0) from %s
                where created_at >= :from and created_at < :to
                """.formatted(USAGE))
                .param("from", from)
                .param("to", to)
                .query(Long.class)
                .single();
    }

    public Map<AiFeature, FeatureTotals> totalsByFeature(Instant from, Instant to) {
        Map<AiFeature, FeatureTotals> totals = new EnumMap<>(AiFeature.class);
        jdbc.sql("""
                select feature, sum(requests) as requests, sum(input_tokens) as input_tokens,
                    sum(output_tokens) as output_tokens
                from %s
                where created_at >= :from and created_at < :to
                group by feature
                """.formatted(USAGE))
                .param("from", from)
                .param("to", to)
                .query((ResultSet rs) -> {
                    totals.put(AiFeature.valueOf(rs.getString("feature")), new FeatureTotals(rs.getLong("requests"),
                            rs.getLong("input_tokens"), rs.getLong("output_tokens")));
                });
        return totals;
    }

    /** Totals per model of requests in {@code [from, to)}, most tokens first. */
    public List<ModelTotals> totalsByModel(Instant from, Instant to) {
        return jdbc.sql("""
                select model_id, max(provider) as provider, max(model) as model, sum(requests) as requests,
                    sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens
                from %s
                where created_at >= :from and created_at < :to
                group by model_id, case when model_id is null then provider || '/' || model end
                order by sum(input_tokens + output_tokens) desc, max(model)
                """.formatted(USAGE))
                .param("from", from)
                .param("to", to)
                .query(RecordRowMapper.of(ModelTotals.class))
                .list();
    }

    /** Requests in {@code [from, to)}, newest first. */
    public List<AiRequest> findRecent(Instant from, Instant to, int limit) {
        return findRecent(from, to, 0, limit);
    }

    /** Requests in {@code [from, to)}, newest first, skipping the first {@code offset}. */
    public List<AiRequest> findRecent(Instant from, Instant to, int offset, int limit) {
        return jdbc.sql("""
                select id, feature, provider, model, model_id, status, input_tokens, output_tokens, duration_ms,
                    error, created_at
                from ai.requests
                where created_at >= :from and created_at < :to
                order by created_at desc, id desc
                offset :offset rows fetch next :limit rows only
                """)
                .param("from", from)
                .param("to", to)
                .param("offset", offset)
                .param("limit", limit)
                .query(RecordRowMapper.of(AiRequest.class))
                .list();
    }

    /** The time of the oldest request before {@code before}, if any. */
    public Optional<Instant> oldestBefore(Instant before) {
        return jdbc.sql("""
                select created_at from ai.requests where created_at < :before
                order by created_at fetch first 1 rows only
                """)
                .param("before", before)
                .query(Instant.class)
                .optional();
    }

    /**
     * Moves the requests in {@code [from, to)} into the totals of the month starting at {@code from}, grouped as
     * {@link #totalsByFeature} and {@link #totalsByModel} group them, and deletes them; call in a transaction.
     *
     * @return number of removed requests (0 on a rerun)
     */
    public int foldMonth(Instant from, Instant to) {
        jdbc.sql("""
                insert into ai.usage_months (month_start, feature, model_id, provider, model, requests, input_tokens,
                    output_tokens)
                select :from, feature, model_id, max(provider), max(model), count(*), sum(input_tokens),
                    sum(output_tokens)
                from ai.requests
                where created_at >= :from and created_at < :to
                group by feature, model_id, case when model_id is null then provider || '/' || model end
                """)
                .param("from", from)
                .param("to", to)
                .update();
        return jdbc.sql("delete from ai.requests where created_at >= :from and created_at < :to")
                .param("from", from)
                .param("to", to)
                .update();
    }
}
