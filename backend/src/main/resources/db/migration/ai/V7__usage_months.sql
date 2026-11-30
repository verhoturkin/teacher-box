-- Totals of whole months whose requests were removed from the log after 12 months (ADR-0074), grouped as the usage
-- page groups the log: per feature and per model (model_id, or provider and model for requests without one).
create table usage_months (
    month_start   timestamp with time zone not null,
    feature       varchar(32)              not null,
    model_id      uuid,
    provider      varchar(32)              not null,
    model         varchar(100)             not null,
    requests      bigint                   not null,
    input_tokens  bigint                   not null,
    output_tokens bigint                   not null
);

create index ix_usage_months_start on usage_months (month_start);
