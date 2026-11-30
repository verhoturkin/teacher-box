-- Schedule module: repeat rules, lessons of a student or a group with their participants (ADR-0011), notes,
-- plans and homework, students' change requests, sent reminders, calendar feeds, the teacher's Google Calendar,
-- time off and lesson rules. Times are instants in UTC; a repeat rule keeps its local time and the lessons are
-- generated in the instance time zone. student_id, group_id, plan_id and assignment_id refer to other modules by
-- value only.

-- A repeat rule: one weekday each (weekdays holds it), every interval_weeks weeks counted from origin_date.
create table repeat_rules (
    id               uuid                     primary key,
    student_id       uuid,
    group_id         uuid,
    weekdays         varchar(80)              not null,
    start_time       time                     not null,
    duration_minutes integer                  not null,
    interval_weeks   integer                  not null,
    starts_on        date                     not null,
    ends_on          date,
    title            varchar(500),
    meeting_url      varchar(1000),
    generated_until  date                     not null,
    created_at       timestamp with time zone not null,
    updated_at       timestamp with time zone not null,
    version          bigint                   not null,
    origin_date      date                     not null,
    constraint ck_repeat_rules_duration check (duration_minutes between 1 and 600),
    constraint ck_repeat_rules_interval check (interval_weeks between 1 and 4),
    constraint ck_repeat_rule_owner check ((student_id is null) <> (group_id is null))
);

create index ix_repeat_rule_student on repeat_rules (student_id);
create index ix_repeat_rule_group on repeat_rules (group_id);

-- Dates of a rule without a lesson: the teacher removed it or it was never generated.
create table repeat_exceptions (
    rule_id         uuid not null references repeat_rules (id),
    occurrence_date date not null,
    primary key (rule_id, occurrence_date)
);

create table lessons (
    id                   uuid                     primary key,
    -- The group of a group lesson; the students are the participants.
    group_id             uuid,
    -- The repeat rule of the lesson and its date in the rule.
    series_id            uuid,
    series_date          date,
    starts_at            timestamp with time zone not null,
    ends_at              timestamp with time zone not null,
    duration_minutes     integer                  not null,
    -- The lesson's name; the topic is what the lesson covers (ADR-0053).
    title                varchar(500),
    meeting_url          varchar(1000),
    status               varchar(16)              not null,
    cancelled_by         varchar(16),
    cancel_reason        varchar(500),
    original_starts_at   timestamp with time zone,
    created_at           timestamp with time zone not null,
    updated_at           timestamp with time zone not null,
    version              bigint                   not null,
    -- The teacher changed this lesson by hand: editing the rule leaves it as it is.
    individually_changed boolean                  default false not null,
    -- The lesson summary, shared with the participants.
    summary              varchar(4000),
    summary_updated_at   timestamp with time zone,
    topic                varchar(500),
    -- The working lesson plan of textbooks, one per lesson and a plan on at most one lesson; null: none.
    plan_id              uuid,
    constraint fk_lessons_repeat_rule foreign key (series_id) references repeat_rules (id),
    constraint ck_lessons_status check (status in ('SCHEDULED', 'CONDUCTED', 'MISSED', 'CANCELLED')),
    constraint ck_lessons_cancelled_by check (cancelled_by in ('TEACHER', 'STUDENT')),
    constraint ck_lessons_duration check (duration_minutes between 1 and 600)
);

create index ix_lessons_starts on lessons (starts_at);
create index ix_lessons_group on lessons (group_id, starts_at);
create unique index ux_lessons_series_date on lessons (series_id, series_date);
-- Unmarked lessons (status + end) are counted on every summary.
create index ix_lessons_status_ends on lessons (status, ends_at);
create unique index ux_lessons_plan on lessons (plan_id);

-- The teacher's private notes on a lesson, per student.
create table lesson_notes (
    lesson_id  uuid                     not null references lessons (id),
    student_id uuid                     not null,
    note       varchar(4000)            not null,
    updated_at timestamp with time zone not null,
    primary key (lesson_id, student_id)
);

-- Homework of a lesson (ADR-0071): working assignments, many per lesson and an assignment on at most one lesson
-- (the primary key). Deleting the lesson deletes its links, the assignments stay.
create table lesson_assignments (
    assignment_id uuid    primary key,
    lesson_id     uuid    not null references lessons (id) on delete cascade,
    position      integer not null
);

create index ix_lesson_assignments_lesson on lesson_assignments (lesson_id, position);

-- The students of a lesson with their attendance; a charged outcome has a completion id for billing.
create table lesson_participants (
    lesson_id     uuid        not null,
    student_id    uuid        not null,
    position      integer     not null,
    attendance    varchar(16) not null,
    completion_id uuid,
    constraint pk_lesson_participants primary key (lesson_id, student_id),
    constraint fk_lesson_participants_lesson foreign key (lesson_id) references lessons (id) on delete cascade,
    constraint ck_lesson_participants_attendance
        check (attendance in ('EXPECTED', 'ATTENDED', 'MISSED', 'EXCUSED')),
    constraint ck_lesson_participants_completion
        check ((completion_id is null) = (attendance in ('EXPECTED', 'EXCUSED')))
);

create index ix_lesson_participants_student on lesson_participants (student_id, lesson_id);
create unique index ux_lesson_participants_completion on lesson_participants (completion_id);

create table change_requests (
    id                 uuid                     primary key,
    lesson_id          uuid                     not null,
    student_id         uuid                     not null,
    kind               varchar(16)              not null,
    proposed_starts_at timestamp with time zone,
    comment            varchar(500),
    status             varchar(16)              not null,
    resolution_comment varchar(500),
    created_at         timestamp with time zone not null,
    resolved_at        timestamp with time zone,
    version            bigint                   not null,
    -- Who sent the request: the student, or a guardian on the child's behalf (ADR-0069).
    requested_by       uuid                     not null,
    constraint fk_change_requests_lesson foreign key (lesson_id) references lessons (id) on delete cascade,
    constraint ck_change_requests_kind check (kind in ('RESCHEDULE', 'CANCEL')),
    constraint ck_change_requests_status
        check (status in ('PENDING', 'APPROVED', 'DECLINED', 'WITHDRAWN', 'OUTDATED'))
);

create index ix_change_requests_lesson on change_requests (lesson_id);
create index ix_change_requests_status on change_requests (status, created_at);
create index ix_change_requests_student on change_requests (student_id, created_at);

-- A reminder is sent once per lesson and advance time; rescheduling a lesson clears its rows.
create table reminders_sent (
    lesson_id      uuid                     not null,
    before_minutes integer                  not null,
    sent_at        timestamp with time zone not null,
    constraint pk_reminders_sent primary key (lesson_id, before_minutes),
    constraint fk_reminders_sent_lesson foreign key (lesson_id) references lessons (id) on delete cascade
);

-- Secret links to the calendar in iCalendar format; only a hash of the token is stored.
create table feeds (
    owner_id   uuid                     primary key,
    token_hash varchar(64)              not null,
    created_at timestamp with time zone not null,
    constraint ux_feeds_token unique (token_hash)
);

-- Google Calendar of the teacher: one connection per instance, pending OAuth authorizations and the lessons
-- that Teacher Box put into the calendar (the event id is the lesson id without dashes).
create table google_connection (
    id            integer                  primary key,
    client_id     varchar(300),
    client_secret varchar(300),
    refresh_token varchar(1000),
    calendar_id   varchar(300),
    busy_enabled  boolean                  not null,
    status        varchar(24)              not null,
    last_error    varchar(1000),
    last_sync_at  timestamp with time zone,
    connected_at  timestamp with time zone,
    updated_at    timestamp with time zone not null,
    constraint ck_google_connection_single check (id = 1),
    constraint ck_google_connection_status check (status in ('NOT_CONNECTED', 'CONNECTED', 'NEEDS_RECONNECT'))
);

-- A started authorization: the state parameter is stored as a hash and used once.
create table google_oauth_states (
    state_hash   varchar(64)              primary key,
    redirect_uri varchar(1000)            not null,
    busy         boolean                  not null,
    expires_at   timestamp with time zone not null
);

create table google_events (
    lesson_id      uuid                     primary key,
    synced_version bigint                   not null,
    synced_at      timestamp with time zone not null
);

-- Time the teacher does not work: once (from one instant to another) or every week on the given
-- weekdays from a local time to a local time of the instance time zone (an end not after the start
-- is on the next day). Students see it as busy time.
create table off_times (
    id         uuid                     primary key,
    kind       varchar(8)               not null,
    starts_at  timestamp with time zone,
    ends_at    timestamp with time zone,
    weekdays   varchar(80),
    start_time time,
    end_time   time,
    starts_on  date,
    ends_on    date,
    note       varchar(500),
    created_at timestamp with time zone not null,
    updated_at timestamp with time zone not null,
    version    bigint                   not null,
    constraint ck_off_times_kind check (kind in ('ONCE', 'WEEKLY')),
    constraint ck_off_times_once check (kind <> 'ONCE' or (starts_at is not null and ends_at > starts_at)),
    constraint ck_off_times_weekly check (kind <> 'WEEKLY'
        or (weekdays is not null and start_time is not null and end_time is not null and starts_on is not null))
);

create index ix_off_times_ends on off_times (kind, ends_at);

-- The teacher's lesson rules (ADR-0056): a single row once one is set; an empty value is the default.
-- Durations are ISO-8601 (PT24H); reminders are comma-separated durations, '' — no reminders. Working hours:
-- one range of every day in the teacher's zone, 'HH:mm'; empty — the default 08:00–21:00.
create table settings (
    id                int                      primary key,
    default_duration  int,
    late_cancellation varchar(30),
    reminders         varchar(200),
    horizon           varchar(30),
    updated_at        timestamp with time zone not null,
    version           bigint                   not null,
    work_start        varchar(5),
    work_end          varchar(5),
    constraint ck_settings_single check (id = 1),
    constraint ck_settings_default_duration check (default_duration between 1 and 600)
);
