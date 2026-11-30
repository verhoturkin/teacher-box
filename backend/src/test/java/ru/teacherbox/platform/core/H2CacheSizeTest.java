package ru.teacherbox.platform.core;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

/** The production database URL gives H2 a page cache of 64 MB (load test 479.3, load/report.md). */
class H2CacheSizeTest {

    @Test
    void productionUrlSetsTheCacheSize(@TempDir Path dataDir) throws SQLException {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yaml"));
        Properties properties = yaml.getObject();
        String url = properties.getProperty("spring.datasource.url")
                .replace("${teacherbox.data-dir}", dataDir.toString().replace('\\', '/'));

        try (Connection connection = DriverManager.getConnection(url, "sa", "");
                Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery(
                        "SELECT SETTING_VALUE FROM INFORMATION_SCHEMA.SETTINGS WHERE SETTING_NAME = 'CACHE_SIZE'")) {
            assertThat(result.next()).isTrue();
            assertThat(result.getString(1)).isEqualTo("65536");
        }
    }
}
