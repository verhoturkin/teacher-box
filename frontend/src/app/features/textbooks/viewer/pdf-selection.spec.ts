import { PdfPageSelection } from './pdf-selection';

describe('PdfPageSelection', () => {
  it('toggles single pages, formats compact ranges and clears', () => {
    const selection = new PdfPageSelection();
    expect(selection.count()).toBe(0);
    expect(selection.pages()).toEqual([]);
    expect(selection.ranges()).toBe('');

    selection.toggle(7);
    selection.toggle(2);
    selection.toggle(1);
    selection.toggle(3);
    expect(selection.count()).toBe(4);
    expect(selection.pages()).toEqual([1, 2, 3, 7]);
    expect(selection.ranges()).toBe('1-3, 7');
    expect(selection.has(2)).toBe(true);
    expect(selection.has(4)).toBe(false);

    selection.toggle(2);
    expect(selection.pages()).toEqual([1, 3, 7]);
    expect(selection.ranges()).toBe('1, 3, 7');

    selection.clear();
    expect(selection.count()).toBe(0);
    expect(selection.ranges()).toBe('');
  });

  it('supports Shift-click range selection forward, backward and for unchecking', () => {
    const selection = new PdfPageSelection();

    // Shift-click without prior anchor acts as a normal toggle.
    selection.toggle(2, true);
    expect(selection.pages()).toEqual([2]);

    // Shift-click forward selects 2..5.
    selection.toggle(5, true);
    expect(selection.pages()).toEqual([2, 3, 4, 5]);
    expect(selection.ranges()).toBe('2-5');

    // Shift-click backward from 5 to 3 unchecks 3..5 (since 3 was checked).
    selection.toggle(3, true);
    expect(selection.pages()).toEqual([2]);

    // Ignores non-positive or fractional page numbers.
    selection.toggle(0);
    selection.toggle(-1);
    selection.toggle(2.5);
    expect(selection.pages()).toEqual([2]);
  });

  it('sets pages directly, filters invalid numbers and resets anchor', () => {
    const selection = new PdfPageSelection();
    selection.toggle(1);
    selection.set([5, 2, 2, 0, -3, 1.5, 3]);
    expect(selection.pages()).toEqual([2, 3, 5]);
    expect(selection.ranges()).toBe('2-3, 5');

    // Anchor was reset, so Shift-click toggles only the clicked page.
    selection.toggle(6, true);
    expect(selection.pages()).toEqual([2, 3, 5, 6]);
  });
});
