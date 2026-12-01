package ru.teacherbox.platform.backup;

import org.springframework.boot.actuate.endpoint.annotation.Endpoint;
import org.springframework.boot.actuate.endpoint.annotation.WriteOperation;

/**
 * {@code POST /actuator/backup}: a backup before {@code teacherbox update}, asked from inside the backend
 * container (only the loopback address may call it; the frontend's nginx never exposes {@code /actuator/}).
 */
@Endpoint(id = "backup")
public class BackupEndpoint {

    private final BackupService backups;

    BackupEndpoint(BackupService backups) {
        this.backups = backups;
    }

    /** @return the name of the new backup */
    @WriteOperation
    public String create() {
        return backups.create().name();
    }
}
