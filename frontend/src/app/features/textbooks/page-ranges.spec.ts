import { MAX_BOARD_PAGES, firstPage, formatPageRanges, parsePages } from './page-ranges';

describe('parsePages', () => {
  it('reads pages like the backend', () => {
    expect(parsePages(' 7, 1 – 3;2  5 -6 ', null)).toEqual({
      pages: [1, 2, 3, 5, 6, 7],
      text: '1-3, 5-7',
    });
    expect(parsePages('4', 10)).toEqual({ pages: [4], text: '4' });
    expect(parsePages('1,3', 10)?.text).toBe('1, 3');
  });

  it('refuses what is not pages, past the end or too many', () => {
    for (const value of ['', ' ', '0', '3-1', 'a', '1-', '11']) {
      expect(parsePages(value, 10)).toBeNull();
    }
    expect(parsePages(`1-${String(MAX_BOARD_PAGES + 1)}`, null)).toBeNull();
    expect(parsePages('1-20, 30-45', null)).toBeNull();
  });
});

describe('formatPageRanges', () => {
  it('formats sorted compact ranges and ignores duplicates or invalid numbers', () => {
    expect(formatPageRanges([])).toBe('');
    expect(formatPageRanges([0, -2, 1.5])).toBe('');
    expect(formatPageRanges([7, 2, 1, 3, 2, 5, 6])).toBe('1-3, 5-7');
    expect(formatPageRanges([4])).toBe('4');
  });
});

describe('firstPage', () => {
  it('returns the lowest 1-based page or null', () => {
    expect(firstPage('12-14, 20')).toBe(12);
    expect(firstPage('20, 7-8')).toBe(7);
    expect(firstPage('0')).toBeNull();
    expect(firstPage('')).toBeNull();
    expect(firstPage(null)).toBeNull();
  });
});
