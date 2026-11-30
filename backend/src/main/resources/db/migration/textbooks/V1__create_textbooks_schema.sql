-- Textbooks (ADR-0033): one file each, shared with any number of students and groups; courses and lesson plans
-- (ADR-0071). member_id, student_id and group_id refer to identity students and groups by value only.

-- Courses: named programmes owned by textbooks. A textbook belongs to at most one course, a student and a group
-- study at most one current course, and a textbook can be shared with «Ученики курса» (member_type COURSE: the
-- students of the course and the members of its groups). name_key is the lower-case name.
create table courses (
    id       uuid         primary key,
    name     varchar(100) not null,
    name_key varchar(100) not null,
    position integer      not null,
    version  bigint       not null,
    constraint uq_courses_name unique (name_key)
);

create table textbooks (
    id           uuid                     primary key,
    kind         varchar(10)              not null,
    title        varchar(200)             not null,
    page_count   integer,
    format       varchar(10)              not null,
    file_key     varchar(36)              not null,
    filename     varchar(255)             not null,
    content_type varchar(100)             not null,
    size         bigint                   not null,
    created_at   timestamp with time zone not null,
    updated_at   timestamp with time zone not null,
    version      bigint                   not null,
    -- The cover of a PDF textbook: its first page as a thumbnail, a file of the textbooks namespace in
    -- FileStorage, made on upload (or on the first request). Empty until then.
    cover_key    varchar(36),
    course_id    uuid                     references courses (id),
    constraint ck_textbooks_kind check (kind in ('TEXTBOOK', 'WORKBOOK', 'OTHER')),
    constraint ck_textbooks_format check (format in ('IMAGE', 'PDF', 'DOCUMENT'))
);

create index ix_textbooks_created on textbooks (created_at, id);
create index ix_textbooks_course on textbooks (course_id);

create table textbook_members (
    textbook_id uuid       not null references textbooks (id) on delete cascade,
    member_type varchar(8) not null,
    member_id   uuid       not null,
    primary key (textbook_id, member_type, member_id),
    constraint ck_textbook_members_type check (member_type in ('STUDENT', 'GROUP', 'COURSE'))
);

create index ix_textbook_members_member on textbook_members (member_id);

create table student_courses (
    student_id uuid primary key,
    course_id  uuid not null references courses (id) on delete cascade
);

create index ix_student_courses_course on student_courses (course_id);

create table group_courses (
    group_id  uuid primary key,
    course_id uuid not null references courses (id) on delete cascade
);

create index ix_group_courses_course on group_courses (course_id);

-- Lesson plans: a Markdown plan with textbook pages and videos. A bank item (bank = true) is an original kept for
-- reuse; a working item (bank = false) is a plan for one lesson, the link is kept by schedule.
-- source_id - the bank item a working item came from or was saved as; deleting the original keeps its copies.
create table lesson_plans (
    id         uuid                     primary key,
    title      varchar(200)             not null,
    body       varchar(20000)           not null,
    course_id  uuid                     references courses (id) on delete set null,
    bank       boolean                  not null,
    source_id  uuid                     references lesson_plans (id) on delete set null,
    created_at timestamp with time zone not null,
    updated_at timestamp with time zone not null,
    version    bigint                   not null
);

create index ix_lesson_plans_bank on lesson_plans (bank, updated_at);
create index ix_lesson_plans_source on lesson_plans (source_id);
create index ix_lesson_plans_course on lesson_plans (course_id);

-- Textbooks of a plan, the rules of homework's assignment_textbooks: pages - the normalized pages ("1-3, 7");
-- null - the whole textbook. A deleted textbook leaves its plans.
create table lesson_plan_textbooks (
    plan_id     uuid         not null references lesson_plans (id) on delete cascade,
    textbook_id uuid         not null references textbooks (id) on delete cascade,
    position    int          not null,
    pages       varchar(200),
    primary key (plan_id, textbook_id)
);

create index ix_lesson_plan_textbooks_textbook on lesson_plan_textbooks (textbook_id);

-- Videos of a plan, the shape of homework's assignment_videos (ADR-0047): up to 5, the transcript shown to the
-- student only with transcript_shown.
create table lesson_plan_videos (
    id               uuid          primary key,
    plan_id          uuid          not null references lesson_plans (id) on delete cascade,
    position         int           not null,
    url              varchar(500)  not null,
    provider         varchar(16)   not null,
    video_id         varchar(100),
    start_seconds    int,
    title            varchar(200),
    transcript       varchar(100000),
    transcript_shown boolean       not null,
    constraint ck_lesson_plan_videos_provider check (provider in ('YOUTUBE', 'RUTUBE', 'VK', 'OTHER'))
);

create index ix_lesson_plan_videos_plan on lesson_plan_videos (plan_id, position);
