alter table textbooks drop constraint ck_textbooks_kind;
alter table textbooks add constraint ck_textbooks_kind
    check (kind in ('TEXTBOOK', 'WORKBOOK', 'AUDIO', 'VIDEO', 'OTHER'));

alter table textbooks drop constraint ck_textbooks_format;
alter table textbooks add constraint ck_textbooks_format
    check (format in ('IMAGE', 'PDF', 'DOCUMENT', 'AUDIO', 'VIDEO'));
