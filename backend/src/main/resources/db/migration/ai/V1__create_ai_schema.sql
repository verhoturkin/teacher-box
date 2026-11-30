-- AI module: providers and models (ADR-0057), log of LLM requests for usage accounting and the monthly
-- token limit (ADR-0006) with totals of old months, the teacher's prompts and system prompts. Only metadata of requests is stored: prompts and answers (which may contain
-- students' work) are not kept.

create table requests (
    id            uuid                     primary key,
    feature       varchar(32)              not null,
    provider      varchar(32)              not null,
    model         varchar(100)             not null,
    status        varchar(16)              not null,
    input_tokens  bigint                   not null,
    output_tokens bigint                   not null,
    duration_ms   bigint                   not null,
    error         varchar(1000),
    created_at    timestamp with time zone not null,
    -- The model of the request among the configured ones; null for a model removed since (the provider
    -- and model names stay in the row).
    model_id      uuid,
    constraint ck_requests_status check (status in ('SUCCEEDED', 'FAILED', 'REFUSED'))
);

create index ix_requests_created on requests (created_at);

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

-- The teacher's library of prompts for drafts of homework.
create table prompts (
    id         uuid                     primary key,
    title      varchar(100)             not null,
    text       varchar(4000)            not null,
    created_at timestamp with time zone not null,
    updated_at timestamp with time zone not null,
    version    bigint                   not null
);

-- System prompts the teacher rewrote (ADR-0043); a feature without a row uses the default from the resources.
create table system_prompts (
    feature    varchar(32)              primary key,
    text       varchar(10000)           not null,
    updated_at timestamp with time zone not null,
    version    bigint                   not null,
    constraint ck_system_prompts_feature check (feature in ('HOMEWORK_DRAFT', 'REVIEW_DRAFT', 'LESSON_SUMMARY',
        'QUIZ_DRAFT', 'LESSON_PLAN', 'PERIOD_SUMMARY'))
);

-- Several AI providers with several models each and one default model (ADR-0057).
create table providers (
    id         uuid                     primary key,
    kind       varchar(32)              not null,
    name       varchar(60)              not null,
    api_key    varchar(1000),
    base_url   varchar(500),
    proxy      varchar(500),
    position   int                      not null,
    created_at timestamp with time zone not null,
    updated_at timestamp with time zone not null,
    version    bigint                   not null,
    constraint ck_providers_kind check (kind in ('anthropic', 'gemini', 'openrouter', 'deepseek',
        'openai-compatible'))
);

create table models (
    id              uuid         primary key,
    provider_id     uuid         not null,
    model_id        varchar(120) not null,
    label           varchar(60)  not null,
    effort          varchar(16),
    fallbacks       boolean      not null,
    max_tokens      bigint       not null,
    timeout_seconds int          not null,
    position        int          not null,
    version         bigint       not null,
    constraint fk_models_provider foreign key (provider_id) references providers (id) on delete cascade,
    constraint uq_models_provider_model unique (provider_id, model_id),
    constraint ck_models_limits check (max_tokens > 0 and timeout_seconds > 0)
);

-- One row (id = 1) once anything is set; without it there is no default model and the limit is the default one.
create table settings (
    id                  int    primary key,
    default_model_id    uuid,
    monthly_token_limit bigint not null,
    version             bigint not null,
    constraint ck_settings_single check (id = 1),
    constraint ck_settings_limit check (monthly_token_limit >= 0),
    constraint fk_settings_default_model foreign key (default_model_id) references models (id) on delete set null
);
