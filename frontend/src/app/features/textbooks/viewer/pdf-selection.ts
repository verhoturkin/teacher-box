import { computed, signal } from '@angular/core';
import { formatPageRanges } from '../page-ranges';

/**
 * Multi-page selection state for the teacher PDF viewer (497.2, 497.3): tracks checked 1-based page
 * numbers, supports Shift-click range selection, and formats the selection as `PageRanges` (`1-3, 7`).
 */
export class PdfPageSelection {
  private readonly state = signal<ReadonlySet<number>>(new Set());
  private anchor: number | null = null;

  readonly selected = this.state.asReadonly();
  readonly pages = computed<readonly number[]>(() => [...this.state()].sort((a, b) => a - b));
  readonly count = computed(() => this.state().size);
  /** Compact `PageRanges` string (e.g. `1-3, 7`), or empty when nothing is selected. */
  readonly ranges = computed(() => formatPageRanges(this.pages()));

  has(page: number): boolean {
    return this.state().has(page);
  }

  toggle(page: number, shiftKey = false): void {
    if (!Number.isInteger(page) || page < 1) return;
    const current = this.state();
    const nextChecked = !current.has(page);
    const next = new Set(current);
    if (shiftKey && this.anchor !== null) {
      const from = Math.min(this.anchor, page);
      const to = Math.max(this.anchor, page);
      for (let p = from; p <= to; p++) {
        if (nextChecked) next.add(p);
        else next.delete(p);
      }
    } else if (nextChecked) {
      next.add(page);
    } else {
      next.delete(page);
    }
    this.anchor = page;
    this.state.set(next);
  }

  set(pages: Iterable<number>): void {
    const next = new Set<number>();
    for (const page of pages) {
      if (Number.isInteger(page) && page >= 1) {
        next.add(page);
      }
    }
    this.anchor = null;
    this.state.set(next);
  }

  clear(): void {
    this.anchor = null;
    this.state.set(new Set());
  }
}
