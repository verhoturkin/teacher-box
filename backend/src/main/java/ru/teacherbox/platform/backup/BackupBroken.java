package ru.teacherbox.platform.backup;

/** A backup failed its check and is marked {@code <name>.broken} (ADR-0075 §3); published synchronously. */
public record BackupBroken(String name) {
}
