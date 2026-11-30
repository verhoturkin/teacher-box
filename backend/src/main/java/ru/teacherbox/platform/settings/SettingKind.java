package ru.teacherbox.platform.settings;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.scheduling.support.CronExpression;
import org.springframework.util.unit.DataSize;
import ru.teacherbox.shared.i18n.Language;

/** What a setting holds and how its value is checked; an empty value is always accepted («not set»). */
public enum SettingKind {

    TEXT,
    NUMBER,
    BOOLEAN,
    /** {@code 15m}, {@code 24h}, {@code 7d} or ISO-8601 {@code PT15M}. */
    DURATION,
    /** {@code 20MB}. */
    DATA_SIZE,
    /** Spring cron with seconds, or {@code -} for none. */
    CRON,
    /** Any http(s) address, e.g. an API with a path. */
    URL,
    /** {@code http://host:port} or {@code socks5://host:port}. */
    PROXY,
    /** One of {@link SettingDefinition#choices()}. */
    CHOICE;

    private static final Pattern WHOLE_NUMBER = Pattern.compile("\\d{1,12}");

    /**
     * @return what is wrong with the value, in the language of the interface; {@code null} if it fits
     */
    public @Nullable String problem(String value, List<String> choices, Language language) {
        if (value.isEmpty()) {
            return null;
        }
        boolean fits = switch (this) {
            case TEXT -> true;
            case NUMBER -> WHOLE_NUMBER.matcher(value).matches();
            case BOOLEAN -> value.equals("true") || value.equals("false");
            case DURATION -> duration(value);
            case DATA_SIZE -> dataSize(value);
            case CRON -> value.equals("-") || CronExpression.isValidExpression(value);
            case URL -> address(value);
            case PROXY -> proxy(value);
            case CHOICE -> choices.contains(value);
        };
        return fits ? null : expected(choices, language);
    }

    /** What a value of this kind looks like. */
    String expected(List<String> choices, Language language) {
        return switch (language) {
            case RU -> switch (this) {
                case TEXT -> "нужен текст";
                case NUMBER -> "нужно целое число";
                case BOOLEAN -> "нужно true или false";
                case DURATION -> "нужна длительность, например 15m, 24h или 7d";
                case DATA_SIZE -> "нужен размер, например 20MB";
                case CRON -> "нужно расписание cron из 6 частей (секунда минута час день месяц день недели) или -";
                case URL -> "нужен адрес, начинающийся с http:// или https://";
                case PROXY -> "нужен адрес прокси вида http://host:port или socks5://host:port";
                case CHOICE -> "нужно одно из значений: " + String.join(", ", choices);
            };
            case EN -> switch (this) {
                case TEXT -> "Enter some text";
                case NUMBER -> "Enter a whole number";
                case BOOLEAN -> "Enter true or false";
                case DURATION -> "Enter a duration, such as 15m, 24h or 7d";
                case DATA_SIZE -> "Enter a file size, such as 20MB";
                case CRON -> "Enter a six-field cron expression (second minute hour day month weekday), or -";
                case URL -> "Enter a URL starting with http:// or https://";
                case PROXY -> "Enter a proxy URL such as http://host:port or socks5://host:port";
                case CHOICE -> "Choose one of: " + String.join(", ", choices);
            };
        };
    }

    private static boolean duration(String value) {
        try {
            DurationStyle.detectAndParse(value);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static boolean dataSize(String value) {
        try {
            DataSize.parse(value);
            return true;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static boolean address(String value) {
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            return (scheme.equals("http") || scheme.equals("https")) && uri.getHost() != null;
        } catch (URISyntaxException e) {
            return false;
        }
    }

    private static boolean proxy(String value) {
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            return (scheme.equals("http") || scheme.equals("socks5")) && uri.getHost() != null && uri.getPort() > 0;
        } catch (URISyntaxException e) {
            return false;
        }
    }
}
