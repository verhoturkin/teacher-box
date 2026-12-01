-- Homework module: assignments (working items and the bank), per-student tasks, submissions, attached
-- files, videos, auto-checked questions and bound textbooks.
-- student_id, board_id, course_id and textbook_id refer to other modules by value only: no foreign
-- keys across schemas.

create table assignments (
    id            uuid                     primary key,
    title         varchar(200)             not null,
    description   varchar(20000),
    due_at        timestamp with time zone,
    created_at    timestamp with time zone not null,
    updated_at    timestamp with time zone not null,
    version       bigint                   not null,
    -- The board the assignment was put on (ADR-0041).
    board_id      uuid,
    -- When the student sees the right answers of the questions (ADR-0052) and how many attempts they
    -- may make (null: unlimited).
    quiz_reveal   varchar(16)              default 'AFTER_SUBMIT' not null,
    quiz_attempts smallint                 default 1,
    -- The course (ADR-0071): a textbooks course by value, checked through textbooks::api.Courses and
    -- cleared when the course is deleted (CourseDeleted). Null: none.
    course_id     uuid,
    -- The bank (ADR-0071): a bank item (bank = true) is an original kept for reuse, content only,
    -- never given out; a working item (bank = false) is an assignment for students. source_id: the
    -- bank item a working item came from or was saved as; deleting the original keeps its copies.
    bank          boolean                  default false not null,
    source_id     uuid                     references assignments (id) on delete set null,
    constraint ck_assignments_quiz_reveal check (quiz_reveal in ('AFTER_SUBMIT', 'AFTER_DUE', 'NEVER'))
);

create index ix_assignments_course on assignments (course_id);
create index ix_assignments_bank on assignments (bank, created_at);
create index ix_assignments_source on assignments (source_id);

-- Who a draft is meant for: kept until the assignment is given out, never shown to students.
create table assignment_draft_students (
    assignment_id uuid not null references assignments (id) on delete cascade,
    student_id    uuid not null,
    primary key (assignment_id, student_id)
);

create table tasks (
    id                    uuid                     primary key,
    assignment_id         uuid                     not null,
    student_id            uuid                     not null,
    status                varchar(16)              not null,
    grade                 varchar(20),
    teacher_comment       varchar(5000),
    assigned_at           timestamp with time zone not null,
    submitted_at          timestamp with time zone,
    reviewed_at           timestamp with time zone,
    due_reminder_sent_at  timestamp with time zone,
    version               bigint                   not null,
    constraint fk_tasks_assignment foreign key (assignment_id) references assignments (id),
    constraint uq_tasks_assignment_student unique (assignment_id, student_id),
    constraint ck_tasks_status check (status in ('ASSIGNED', 'SUBMITTED', 'RETURNED', 'ACCEPTED'))
);

create index ix_tasks_student on tasks (student_id);
create index ix_tasks_status on tasks (status);

create table submissions (
    id           uuid                     primary key,
    task_id      uuid                     not null,
    text         varchar(20000),
    submitted_at timestamp with time zone not null,
    constraint fk_submissions_task foreign key (task_id) references tasks (id)
);

create index ix_submissions_task on submissions (task_id);

create table attachments (
    id           uuid                     primary key,
    owner_type   varchar(16)              not null,
    owner_id     uuid                     not null,
    file_key     varchar(64)              not null,
    filename     varchar(255)             not null,
    content_type varchar(100)             not null,
    size_bytes   bigint                   not null,
    sha256       varchar(64)              not null,
    uploaded_at  timestamp with time zone not null,
    constraint ck_attachments_owner check (owner_type in ('ASSIGNMENT', 'SUBMISSION'))
);

create index ix_attachments_owner on attachments (owner_type, owner_id);

-- Textbooks bound to assignments (ADR-0033). pages - the normalized pages ("1-3, 7"); null - the whole textbook.
create table assignment_textbooks (
    assignment_id uuid                     not null references assignments (id) on delete cascade,
    textbook_id   uuid                     not null,
    pages         varchar(200),
    bound_at      timestamp with time zone not null,
    primary key (assignment_id, textbook_id)
);

-- Videos of assignments by link (ADR-0047): YouTube, Rutube, VK Video or any other http(s) link.
-- transcript - lines "[m:ss] text" the AI reads; the student sees it only when transcript_shown.
create table assignment_videos (
    id               uuid          primary key,
    assignment_id    uuid          not null references assignments (id) on delete cascade,
    position         int           not null,
    url              varchar(500)  not null,
    provider         varchar(16)   not null,
    video_id         varchar(100),
    start_seconds    int,
    title            varchar(200),
    transcript       varchar(100000),
    transcript_shown boolean       not null,
    constraint ck_assignment_videos_provider check (provider in ('YOUTUBE', 'RUTUBE', 'VK', 'OTHER'))
);

create index ix_assignment_videos_assignment on assignment_videos (assignment_id, position);

-- Auto-checked questions of assignments (ADR-0052).
-- options / answer hold JSON whose shape depends on the type (see QuestionCodec); ids inside are stable.
create table assignment_questions (
    id            uuid          primary key,
    assignment_id uuid          not null references assignments (id) on delete cascade,
    position      int           not null,
    type          varchar(16)   not null,
    text          varchar(2000) not null,
    options       varchar(10000),
    answer        varchar(4000),
    points        smallint      not null,
    explanation   varchar(2000),
    constraint ck_assignment_questions_type check (type in
        ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'SHORT_TEXT', 'NUMBER', 'MATCHING', 'ORDERING'))
);

create index ix_assignment_questions_assignment on assignment_questions (assignment_id, position);

create table quiz_attempts (
    id           uuid                     primary key,
    task_id      uuid                     not null references tasks (id),
    started_at   timestamp with time zone not null,
    submitted_at timestamp with time zone,
    score_points int,
    max_points   int
);

create index ix_quiz_attempts_task on quiz_attempts (task_id);

create table quiz_answers (
    attempt_id  uuid          not null references quiz_attempts (id) on delete cascade,
    question_id uuid          not null references assignment_questions (id) on delete cascade,
    answer      varchar(4000) not null,
    correct     boolean       not null,
    points      int           not null,
    overridden  boolean       not null,
    primary key (attempt_id, question_id)
);

-- The teacher's homework settings (ADR-0056): a single row once one is set; an empty value is the default.
-- due_soon_window: ISO-8601 duration of the reminder before the due date, e.g. PT24H.
create table settings (
    id              int                      primary key,
    due_soon_window varchar(30),
    updated_at      timestamp with time zone not null,
    version         bigint                   not null,
    constraint ck_settings_single check (id = 1)
);
