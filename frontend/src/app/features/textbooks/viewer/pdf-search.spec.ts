import { highlightTextLayer, searchDocumentText } from './pdf-search';

describe('searchDocumentText', () => {
  it('finds case-insensitive matches across pages in order', () => {
    const texts = new Map<number, string>([
      [1, 'Present Simple and simple rules'],
      [2, 'Past Continuous'],
      [3, 'Another SIMPLE example'],
    ]);

    expect(searchDocumentText(texts, 3, '   ')).toEqual([]);
    expect(searchDocumentText(texts, 3, 'missing')).toEqual([]);
    expect(searchDocumentText(texts, 3, 'simple')).toEqual([
      { pageNumber: 1, matchIndexOnPage: 0 },
      { pageNumber: 1, matchIndexOnPage: 1 },
      { pageNumber: 3, matchIndexOnPage: 0 },
    ]);
  });
});

describe('highlightTextLayer', () => {
  function makeDivs(lines: readonly string[]): HTMLElement[] {
    return lines.map((line) => {
      const span = document.createElement('span');
      span.textContent = line;
      return span;
    });
  }

  it('wraps matches in marks, highlights the active match, and restores plain text on clear', () => {
    const originals = ['Present Simple and simple', 'No hit here', 'Simple end'];
    const divs = makeDivs(originals);

    highlightTextLayer(divs, originals, 'simple', 1);

    const marks = divs.flatMap((div) => [...div.querySelectorAll('mark')]);
    expect(marks.map((m) => m.textContent)).toEqual(['Simple', 'simple', 'Simple']);
    expect(marks[0]?.classList.contains('tb-pdf-match--active')).toBe(false);
    expect(marks[1]?.classList.contains('tb-pdf-match--active')).toBe(true);
    expect(marks[2]?.classList.contains('tb-pdf-match--active')).toBe(false);
    expect(divs[1]?.textContent).toBe('No hit here');

    // Clearing the query restores original text with no marks left.
    highlightTextLayer(divs, originals, '', null);
    expect(divs.flatMap((div) => [...div.querySelectorAll('mark')])).toHaveLength(0);
    expect(divs.map((d) => d.textContent)).toEqual(originals);
  });
});
