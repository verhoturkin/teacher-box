package ru.teacherbox.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.OptimisticLockingFailureException;
import ru.teacherbox.ai.domain.AiModel;
import ru.teacherbox.ai.domain.AiProvider;
import ru.teacherbox.ai.domain.AiSettings;
import ru.teacherbox.ai.domain.ProviderKind;
import ru.teacherbox.ai.persistence.ProviderRepository;
import ru.teacherbox.shared.reset.DataReset;

/** The providers and models in the {@code ai} schema (ADR-0057). */
@AiIntegrationTest
class ProvidersIntegrationTests {

    @Autowired
    ProviderRepository providers;

    @Autowired
    FakeProvider fake;

    @Autowired
    java.util.List<DataReset> resets;

    @BeforeEach
    void empty() {
        resets.stream().filter(reset -> reset.tables().contains("ai.providers")).forEach(DataReset::erase);
        assertThat(providers.settings()).isEqualTo(AiSettings.NONE);
    }

    @AfterEach
    void restore() {
        fake.install();
    }

    @Test
    void changesAreVersionedAndAProviderGoesWithItsModels() {
        AiProvider provider = new AiProvider(UUID.randomUUID(), ProviderKind.DEEPSEEK, "DeepSeek", "sk", null, null,
                0, 0);
        providers.insert(provider, Instant.EPOCH);
        AiModel model = AiFixtures.model(provider, "deepseek-flash");
        providers.insert(model);
        providers.saveSettings(model.id(), 10, providers.settings().version());

        AiProvider renamed = providers.update(new AiProvider(provider.id(), provider.kind(), "Мой DeepSeek", "sk2",
                null, "socks5://vpn:1080", 1, 0), Instant.EPOCH);
        assertThat(renamed.version()).isEqualTo(1);
        assertThat(providers.findProvider(provider.id())).contains(renamed);
        assertThatThrownBy(() -> providers.update(provider, Instant.EPOCH))
                .isInstanceOf(OptimisticLockingFailureException.class);

        AiModel relabelled = providers.update(new AiModel(model.id(), provider.id(), "deepseek-pro", "Pro", null,
                false, 100, Duration.ofSeconds(10), 1, 0));
        assertThat(providers.findModel(model.id())).contains(relabelled);
        assertThatThrownBy(() -> providers.update(model)).isInstanceOf(OptimisticLockingFailureException.class);
        assertThatThrownBy(() -> providers.saveSettings(null, 1, 99))
                .isInstanceOf(OptimisticLockingFailureException.class);
        assertThatThrownBy(() -> providers.saveSettings(null, 1, 0))
                .as("the row is there already").isInstanceOf(OptimisticLockingFailureException.class);

        AiModel second = AiFixtures.model(provider, "deepseek-flash");
        providers.insert(second);
        assertThat(providers.deleteModel(second.id())).isTrue();
        assertThat(providers.deleteModel(second.id())).isFalse();

        assertThat(providers.deleteProvider(provider.id())).isTrue();
        assertThat(providers.findModel(model.id())).isEmpty();
        assertThat(providers.settings().defaultModelId()).as("the default model is unset").isNull();
        assertThat(providers.deleteProvider(provider.id())).isFalse();
    }
}
