import { locale } from '@core/i18n/language';
import { SHARED_T } from '@shared/i18n/texts';
import { fromIsoDate } from './iso-date';

/**
 * Dates for people, one style for the whole portal (design system §14): lists name the day
 * relative to today, a period is a range of days; the year shows only when it is not this one.
 * Records (the ledger, receipts, backups, logs) keep the fixed `dd.MM.yyyy`.
 */

/** A `yyyy-MM-dd` day (local midnight) or an instant (`2026-12-04T09:00:00Z`). */
function toDate(value: Date | string): Date {
  return typeof value !== 'string'
    ? value
    : value.length === 10
      ? fromIsoDate(value)
      : new Date(value);
}

function midnight(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

/** «сегодня», «завтра», «вчера», «пт, 4 дек.», «4 дек. 2025 г.» (another year); none — empty. */
export function dayLabel(value: Date | string | null, now = new Date()): string {
  if (value === null) {
    return '';
  }
  const date = toDate(value);
  const days = Math.round((midnight(date) - midnight(now)) / 86_400_000);
  if (days === 0) {
    return SHARED_T.common.today;
  }
  if (days === 1) {
    return SHARED_T.common.tomorrow;
  }
  if (days === -1) {
    return SHARED_T.common.yesterday;
  }
  return date.toLocaleDateString(
    locale(),
    date.getFullYear() === now.getFullYear()
      ? { weekday: 'short', day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  );
}

/**
 * «сегодня, 14:36», «пт, 4 дек., 18:00»: a moment in a list; `capital` starts the line with a
 * capital letter (a title of a row).
 */
export function dayTime(value: Date | string | null, capital = false, now = new Date()): string {
  if (value === null) {
    return '';
  }
  const date = toDate(value);
  const time = date.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const text = `${dayLabel(date, now)}, ${time}`;
  return capital ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** «30 нояб. – 6 дек.», «1–7 дек.», «29 дек. 2026 г. – 4 янв. 2027 г.»: the days of a period. */
export function dateRange(from: Date | string, to: Date | string, now = new Date()): string {
  const start = toDate(from);
  const end = toDate(to);
  const thisYear =
    start.getFullYear() === now.getFullYear() && end.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' }),
  }).formatRange(start, end);
}
