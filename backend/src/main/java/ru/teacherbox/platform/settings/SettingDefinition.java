package ru.teacherbox.platform.settings;

import java.util.List;

/**
 * A setting of the portal: an environment variable (ADR-0016, ADR-0056).
 *
 * @param name    the variable, e.g. {@code TEACHERBOX_AI_PROXY}
 * @param section the key of the section, e.g. {@code ai}: it opens the section by a link ({@code ?open=ai})
 * @param group   the section in the interface, e.g. «ИИ-помощник»
 * @param title   what it is
 * @param hint    how to fill it; may be empty
 * @param choices the allowed values of a {@link SettingKind#CHOICE}
 * @param secret  a password, token or key: never shown, only set anew
 * @param access  who may change it; the teacher's settings are kept in the portal, not here (ADR-0056)
 * @param live    a change applies at once, without a restart: its consumers read it on every call
 */
public record SettingDefinition(String name, String section, Wording group, Wording title, Wording hint, SettingKind kind,
        List<String> choices, boolean secret, Access access, boolean live) {

    /** Who may change the setting. */
    public enum Access {
        /** The administrator in the interface. */
        EDITABLE,
        /** Docker Compose reads it before the portal starts (port, image, limits): only in {@code .env}. */
        DOCKER,
        /**
         * An account: changing it here would give the administrator the teacher's account, i.e. the
         * students' data (ADR-0010), or lock them out; accounts are changed in «Мой аккаунт».
         */
        ACCOUNT,
        /**
         * Only {@code .env} (ADR-0056): needed when the portal cannot be entered (the token secret, the restart
         * after a restore) or read before it starts (the log, the LiveKit address beside its container). A
         * value saved here before stays in force until the administrator removes it.
         */
        ENV
    }

    public SettingDefinition {
        choices = List.copyOf(choices);
        if (live && access != Access.EDITABLE) {
            throw new IllegalArgumentException(name + ": only the administrator's settings apply live");
        }
    }

    /** The administrator changes it in the interface. */
    public boolean editable() {
        return access == Access.EDITABLE;
    }

    /**
     * {@link SettingsFile} may hold it: the administrator's settings and the {@link Access#ENV} ones saved
     * before they became read-only (they apply until removed).
     */
    public boolean stored() {
        return access == Access.EDITABLE || access == Access.ENV;
    }
}
