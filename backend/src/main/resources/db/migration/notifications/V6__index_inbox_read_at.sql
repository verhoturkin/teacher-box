-- Housekeeping (ADR-0074) deletes read notices by read_at.
create index ix_inbox_read_at on inbox (read_at);
