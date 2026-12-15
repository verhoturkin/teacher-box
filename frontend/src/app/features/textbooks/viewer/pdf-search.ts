/** One case-insensitive search match inside an open PDF document. */
export interface PdfSearchMatch {
  readonly pageNumber: number;
  /** 0-based index of this match among all matches on `pageNumber`. */
  readonly matchIndexOnPage: number;
}

/**
 * Finds all non-overlapping case-insensitive occurrences of `query` across pages `1..numPages`.
 */
export function searchDocumentText(
  pageTexts: ReadonlyMap<number, string>,
  numPages: number,
  query: string,
): readonly PdfSearchMatch[] {
  const needle = query.trim().toLocaleLowerCase();
  if (needle.length === 0) return [];
  const matches: PdfSearchMatch[] = [];
  for (let pageNumber = 1; pageNumber <= numPages; pageNumber++) {
    const haystack = (pageTexts.get(pageNumber) ?? '').toLocaleLowerCase();
    let offset = 0;
    let matchIndexOnPage = 0;
    while (offset <= haystack.length - needle.length) {
      const found = haystack.indexOf(needle, offset);
      if (found === -1) break;
      matches.push({ pageNumber, matchIndexOnPage });
      matchIndexOnPage++;
      offset = found + needle.length;
    }
  }
  return matches;
}

/**
 * Highlights case-insensitive occurrences of `query` in rendered PDF.js `TextLayer` spans using
 * `<mark>` elements, distinguishing the active match on the current page. Passing an empty query
 * restores the original plain text.
 */
export function highlightTextLayer(
  textDivs: readonly HTMLElement[],
  originals: readonly string[],
  query: string,
  activeMatchIndexOnPage: number | null,
): void {
  const needle = query.trim().toLocaleLowerCase();
  if (needle.length === 0) {
    for (let i = 0; i < textDivs.length; i++) {
      const div = textDivs[i];
      if (!div) continue;
      div.textContent = originals[i] ?? div.textContent;
    }
    return;
  }

  let matchCounter = 0;
  let activeMark: HTMLElement | null = null;

  for (let i = 0; i < textDivs.length; i++) {
    const div = textDivs[i];
    if (!div) continue;
    const raw = originals[i] ?? div.textContent;
    const lower = raw.toLocaleLowerCase();
    const doc = div.ownerDocument;
    let offset = 0;
    let firstHit = lower.indexOf(needle, offset);
    if (firstHit === -1) {
      div.textContent = raw;
      continue;
    }
    const fragment = doc.createDocumentFragment();
    while (firstHit !== -1) {
      if (firstHit > offset) {
        fragment.append(doc.createTextNode(raw.slice(offset, firstHit)));
      }
      const mark = doc.createElement('mark');
      mark.className = 'tb-pdf-match';
      if (matchCounter === activeMatchIndexOnPage) {
        mark.classList.add('tb-pdf-match--active');
        activeMark = mark;
      }
      mark.textContent = raw.slice(firstHit, firstHit + needle.length);
      fragment.append(mark);
      matchCounter++;
      offset = firstHit + needle.length;
      firstHit = lower.indexOf(needle, offset);
    }
    if (offset < raw.length) {
      fragment.append(doc.createTextNode(raw.slice(offset)));
    }
    div.replaceChildren(fragment);
  }

  if (activeMark !== null && typeof activeMark.scrollIntoView === 'function') {
    activeMark.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
}
