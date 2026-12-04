import { LANGUAGE_KEY, forgetLanguage } from '@core/i18n/language';
import { dateRange, dayLabel, dayTime } from './day-label';

/** The English locale for Intl (the words «сегодня», «завтра» are read once, in Russian). */
function english(): void {
  localStorage.setItem(LANGUAGE_KEY, 'en');
  forgetLanguage();
}

/** Intl puts a narrow no-break space before «г.»: compare plain spaces. */
const plain = (text: string): string => text.replace(/\s/g, ' ');

// Thursday, 3 December 2026, 15:00 local time
const NOW = new Date(2026, 11, 3, 15, 0);

describe('day labels', () => {
  afterEach(() => {
    localStorage.removeItem(LANGUAGE_KEY);
    forgetLanguage();
  });

  it('names today, tomorrow and yesterday', () => {
    expect(dayLabel(new Date(2026, 11, 3, 0, 5), NOW)).toBe('сегодня');
    expect(dayLabel('2026-12-04', NOW)).toBe('завтра');
    expect(dayLabel(new Date(2026, 11, 2, 23, 59), NOW)).toBe('вчера');
    expect(dayLabel(null)).toBe('');
    expect(dayTime(null)).toBe('');
  });

  it('gives other days of this year a weekday and a short month', () => {
    expect(dayLabel('2026-12-05', NOW)).toBe('сб, 5 дек.');
    expect(dayLabel('2026-11-30', NOW)).toBe('пн, 30 нояб.');
    english();
    expect(dayLabel('2026-12-05', NOW)).toBe('Sat 5 Dec');
  });

  it('adds the year to another year', () => {
    expect(plain(dayLabel('2025-12-05', NOW))).toBe('5 дек. 2025 г.');
    english();
    expect(dayLabel('2027-01-04', NOW)).toBe('4 Jan 2027');
  });

  it('joins the day and the time of a moment', () => {
    expect(dayTime(new Date(2026, 11, 3, 14, 36), false, NOW)).toBe('сегодня, 14:36');
    expect(dayTime(new Date(2026, 11, 2, 21, 3).toISOString(), true, NOW)).toBe('Вчера, 21:03');
    expect(dayTime(new Date(2026, 11, 5, 18, 0), false, NOW)).toBe('сб, 5 дек., 18:00');
    english();
    expect(dayTime(new Date(2026, 11, 5, 18, 0), false, NOW)).toBe('Sat 5 Dec, 18:00');
  });

  it('writes a period as a range of days', () => {
    expect(plain(dateRange('2026-11-30', '2026-12-06', NOW))).toBe('30 нояб. – 6 дек.');
    expect(plain(dateRange('2026-12-07', '2026-12-13', NOW))).toBe('7–13 дек.');
    expect(plain(dateRange('2026-12-28', '2027-01-03', NOW))).toBe(
      '28 дек. 2026 г. – 3 янв. 2027 г.',
    );
    english();
    expect(plain(dateRange('2026-11-30', '2026-12-06', NOW))).toBe('30 Nov – 6 Dec');
    expect(plain(dateRange('2026-12-07', '2026-12-13', NOW))).toBe('7 – 13 Dec');
  });
});
