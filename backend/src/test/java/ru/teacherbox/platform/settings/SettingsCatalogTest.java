package ru.teacherbox.platform.settings;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import ru.teacherbox.platform.settings.SettingDefinition.Access;
import ru.teacherbox.shared.i18n.Language;

/**
 * {@code .env.example} holds only what the portal cannot set itself (ADR-0056): the settings the administrator
 * cannot edit. The teacher's and the administrator's settings live in the portal.
 */
class SettingsCatalogTest {

    private static final Pattern VARIABLE = Pattern.compile("^#?\\s*([A-Z][A-Z0-9_]+)=", Pattern.MULTILINE);

    @Test
    void hasEveryVariableOfTheExampleAndNothingElse() throws IOException {
        String example = Files.readString(Path.of("..", ".env.example"));
        Matcher matcher = VARIABLE.matcher(example);
        List<String> variables = matcher.results().map(result -> result.group(1)).toList();

        assertThat(SettingsCatalog.all()).extracting(SettingDefinition::name).doesNotHaveDuplicates();
        assertThat(SettingsCatalog.all()).filteredOn(setting -> !setting.editable())
                .extracting(SettingDefinition::name)
                .containsExactlyInAnyOrderElementsOf(variables);
    }

    @Test
    void theLiveSettingsAreInTheCatalog() {
        assertThat(SettingsCatalog.all()).filteredOn(SettingDefinition::live)
                .extracting(SettingDefinition::name)
                .containsExactlyInAnyOrderElementsOf(SettingsCatalog.LIVE);
        assertThat(SettingsCatalog.all()).filteredOn(setting -> !setting.editable())
                .filteredOn(setting -> setting.access() != Access.ENV)
                .noneMatch(SettingDefinition::stored);
        // read-only since ADR-0056; a value saved before keeps applying until removed
        assertThat(SettingsCatalog.all()).filteredOn(setting -> setting.access() == Access.ENV)
                .allMatch(setting -> setting.stored() && !setting.editable())
                .extracting(SettingDefinition::name)
                .containsExactlyInAnyOrder("TEACHERBOX_SECURITY_JWT_SECRET", "TEACHERBOX_BACKUP_RESTART",
                        "TEACHERBOX_BACKUP_KEY",
                        "TEACHERBOX_MEETINGS_LIVEKIT_API_URL", "LOGGING_STRUCTURED_FORMAT_CONSOLE",
                        "LOGGING_LOGBACK_ROLLINGPOLICY_MAX_FILE_SIZE", "LOGGING_LOGBACK_ROLLINGPOLICY_TOTAL_SIZE_CAP",
                        "LOGGING_LOGBACK_ROLLINGPOLICY_MAX_HISTORY");
    }

    @Test
    void onlyAnEditableSettingAppliesLive() {
        assertThatThrownBy(() -> definition(Access.ENV, true)).isInstanceOf(IllegalArgumentException.class);
        assertThat(definition(Access.EDITABLE, true).editable()).isTrue();
        assertThat(definition(Access.DOCKER, false).editable()).isFalse();
    }

    private static SettingDefinition definition(Access access, boolean live) {
        Wording text = new Wording("т", "t");
        return new SettingDefinition("TEACHERBOX_X", "x", text, text, text, SettingKind.TEXT, List.of(), false,
                access, live);
    }

    @Test
    void secretsAreNeverShownAndAccountsAreNotChangedHere() {
        assertThat(SettingsCatalog.all())
                .filteredOn(setting -> setting.name().matches(".*(PASSWORD|TOKEN|SECRET|API_KEY|BACKUP_KEY)$")
                        && !setting.name().endsWith("_RESET_PASSWORD"))
                .isNotEmpty()
                .allMatch(SettingDefinition::secret);
        assertThat(SettingsCatalog.all())
                .filteredOn(setting -> setting.name().startsWith("TEACHERBOX_IDENTITY_TEACHER_"))
                .allMatch(setting -> setting.access() == Access.ACCOUNT);
        assertThat(SettingsCatalog.find("TEACHERBOX_HTTP_PORT")).get()
                .extracting(SettingDefinition::access).isEqualTo(Access.DOCKER);
        assertThat(SettingsCatalog.find("TEACHERBOX_AI_PROXY")).get()
                .matches(setting -> setting.editable() && setting.live());
        assertThat(SettingsCatalog.find("NOPE")).isEmpty();
        // one key per section, and a key never names two sections
        assertThat(SettingsCatalog.all().stream().map(setting -> setting.section() + "=" + setting.group()).distinct())
                .doesNotHaveDuplicates()
                .hasSameSizeAs(SettingsCatalog.all().stream().map(SettingDefinition::section).distinct().toList());
        assertThat(SettingsCatalog.all()).allSatisfy(setting -> {
            for (Language language : Language.values()) {
                assertThat(setting.title().in(language)).isNotBlank();
                assertThat(setting.group().in(language)).isNotBlank();
                assertThat(setting.hint().in(language).isEmpty()).as(setting.name() + " has a hint in every language")
                        .isEqualTo(setting.hint().ru().isEmpty());
            }
            assertThat(setting.title().en()).doesNotContainPattern("[\\u0400-\\u04FF]");
            assertThat(setting.hint().en()).doesNotContainPattern("[\\u0400-\\u04FF]");
            assertThat(setting.section()).matches("[a-z]+");
            assertThat(setting.kind() == SettingKind.CHOICE).isEqualTo(!setting.choices().isEmpty());
        });
    }
}
