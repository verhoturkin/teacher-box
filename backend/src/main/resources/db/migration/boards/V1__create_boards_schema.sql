-- Boards module (ADR-0028): our own Excalidraw boards and external boards by link, bound to any number of
-- students and groups. member_id and user_id refer to identity by value only.

create table boards (
    id         uuid                     primary key,
    kind       varchar(10)              not null,
    title      varchar(200)             not null,
    url        varchar(1000),
    created_at timestamp with time zone not null,
    updated_at timestamp with time zone not null,
    version    bigint                   not null,
    constraint ck_boards_kind check (kind in ('EXCALIDRAW', 'LINK')),
    constraint ck_boards_url check ((kind = 'LINK' and url is not null) or (kind = 'EXCALIDRAW' and url is null))
);

create index ix_boards_created on boards (created_at, id);

create table board_members (
    board_id    uuid       not null references boards (id) on delete cascade,
    member_type varchar(8) not null,
    member_id   uuid       not null,
    primary key (board_id, member_type, member_id),
    constraint ck_board_members_type check (member_type in ('STUDENT', 'GROUP'))
);

create index ix_board_members_member on board_members (member_id);

-- The Excalidraw scene: elements (with tombstones of deleted ones) and the whitelisted appState as JSON.
create table board_scenes (
    board_id      uuid                     primary key references boards (id) on delete cascade,
    elements      clob                     not null,
    app_state     clob                     not null,
    scene_version bigint                   not null,
    updated_at    timestamp with time zone not null,
    updated_by    uuid
);

-- Images of a board: Excalidraw's fileId -> a file of the boards namespace in FileStorage.
create table board_files (
    board_id     uuid                     not null references boards (id) on delete cascade,
    file_id      varchar(100)             not null,
    file_key     varchar(36)              not null,
    content_type varchar(20)              not null,
    size         bigint                   not null,
    created_at   timestamp with time zone not null,
    primary key (board_id, file_id)
);

create table board_backups (
    id            uuid                     primary key,
    board_id      uuid                     not null references boards (id) on delete cascade,
    kind          varchar(8)               not null,
    elements      clob                     not null,
    app_state     clob                     not null,
    scene_version bigint                   not null,
    created_at    timestamp with time zone not null,
    constraint ck_board_backups_kind check (kind in ('DAILY', 'MANUAL'))
);

create index ix_board_backups_board on board_backups (board_id, created_at);

-- The Excalidraw library of a user (the teacher or a student): the shapes they keep for any board.
create table board_libraries (
    user_id    uuid                     primary key,
    items      clob                     not null,
    updated_at timestamp with time zone not null
);

-- The preview picture of an Excalidraw board (PNG exported by the editor on save): one file of the boards
-- namespace in FileStorage per board.
create table board_previews (
    board_id   uuid                     primary key references boards (id) on delete cascade,
    file_key   varchar(36)              not null,
    size       bigint                   not null,
    updated_at timestamp with time zone not null
);

-- Compact deletion identities kept after pruning the full scene elements.
create table board_deleted_elements (
    board_id        uuid                     not null references boards (id) on delete cascade,
    element_id      varchar(100)             not null,
    element_version bigint                   not null,
    deleted_at      timestamp with time zone not null,
    retired         boolean                  not null,
    primary key (board_id, element_id)
);
