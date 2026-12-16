import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { T } from '../i18n/texts';
import type { PdfDocument, PdfEngine, PdfRenderTask } from './pdf-loader';

const RAIL_THUMB_WIDTH = 136;
const GRID_THUMB_WIDTH = 180;
const FALLBACK_RENDER_LIMIT = 12;

export interface PdfPageToggleEvent {
  readonly page: number;
  readonly shiftKey: boolean;
}

/**
 * Lazily rendered page thumbnails for the teacher PDF viewer (497.2): used both in the collapsible
 * left rail (`mode="rail"`) and in full-screen page-grid mode (`mode="grid"`), with per-page
 * checkboxes and Shift-click range selection.
 */
@Component({
  selector: 'tb-pdf-thumbnails',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.tb-pdf-thumbs--rail]': 'mode() === "rail"',
    '[class.tb-pdf-thumbs--grid]': 'mode() === "grid"',
  },
  template: `
    <div class="tb-pdf-thumbs" role="list" [attr.aria-label]="t.thumbnailsLabel">
      @for (page of pageNumbers(); track page) {
        <div
          #thumbItem
          class="tb-pdf-thumb"
          role="listitem"
          [attr.data-page]="page"
          [class.tb-pdf-thumb--current]="page === currentPage()"
          [class.tb-pdf-thumb--selected]="selectedPages().has(page)"
        >
          <label class="tb-pdf-thumb__check-wrap">
            <input
              type="checkbox"
              class="tb-pdf-thumb__check"
              [checked]="selectedPages().has(page)"
              [attr.aria-label]="t.selectPage(page)"
              (click)="onToggle(page, $event)"
            />
          </label>
          <button
            type="button"
            class="tb-pdf-thumb__open"
            [attr.aria-label]="clickAction() === 'select' ? t.selectPage(page) : t.openPage(page)"
            [attr.aria-current]="clickAction() === 'open' && page === currentPage() ? 'page' : null"
            [attr.aria-pressed]="clickAction() === 'select' ? selectedPages().has(page) : null"
            (click)="onCardClick(page, $event)"
          >
            <span class="tb-pdf-thumb__frame">
              <canvas #thumbCanvas class="tb-pdf-thumb__canvas" [attr.data-page]="page"></canvas>
            </span>
            <span class="tb-pdf-thumb__num">{{ page }}</span>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      overflow-y: auto;
      background: var(--p-md-surface-container-low);
    }

    :host(.tb-pdf-thumbs--rail) {
      width: 11.5rem;
      border-right: 1px solid var(--p-md-outline-variant);
    }

    :host(.tb-pdf-thumbs--grid) {
      width: 100%;
    }

    .tb-pdf-thumbs {
      display: grid;
      gap: var(--tb-space-3);
      padding: var(--tb-space-3);
    }

    :host(.tb-pdf-thumbs--rail) .tb-pdf-thumbs {
      grid-template-columns: 1fr;
    }

    :host(.tb-pdf-thumbs--grid) .tb-pdf-thumbs {
      grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
      max-width: var(--tb-content-max);
      margin: 0 auto;
      padding: var(--tb-space-4);
      gap: var(--tb-space-3);
    }

    .tb-pdf-thumb {
      position: relative;
      display: flex;
      flex-direction: column;
      border-radius: var(--tb-shape-md);
      background: var(--p-md-surface-container);
      outline: 2px solid transparent;
      transition:
        outline-color var(--tb-spring-fast-effects),
        background-color var(--tb-spring-fast-effects);
    }

    .tb-pdf-thumb--current {
      outline-color: var(--p-md-primary);
      background: var(--p-md-secondary-container);
    }

    .tb-pdf-thumb--selected {
      background: var(--p-md-primary-container);
    }

    .tb-pdf-thumb__check-wrap {
      position: absolute;
      inset: var(--tb-space-1-5) auto auto var(--tb-space-1-5);
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 2rem;
      height: 2rem;
      border-radius: var(--tb-shape-sm);
      background: color-mix(in srgb, var(--p-md-surface) 88%, transparent);
      cursor: pointer;
    }

    .tb-pdf-thumb__check {
      width: 1.125rem;
      height: 1.125rem;
      margin: 0;
      accent-color: var(--p-md-primary);
      cursor: pointer;
    }

    .tb-pdf-thumb__open {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--tb-space-1-5);
      width: 100%;
      padding: var(--tb-space-2);
      border: 0;
      border-radius: var(--tb-shape-md);
      background: transparent;
      color: var(--p-md-on-surface);
      cursor: pointer;
      text-align: center;
    }

    .tb-pdf-thumb__open:hover {
      background: color-mix(in srgb, var(--p-md-on-surface) var(--tb-state-hover), transparent);
    }

    .tb-pdf-thumb__frame {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 8rem;
      overflow: hidden;
      border-radius: var(--tb-shape-xs);
      background: var(--p-md-surface);
      border: 1px solid var(--p-md-outline-variant);
    }

    .tb-pdf-thumb__canvas {
      display: block;
      max-width: 100%;
      height: auto;
    }

    .tb-pdf-thumb__num {
      font: var(--tb-type-label-m);
      letter-spacing: var(--tb-tracking-label-m);
      color: var(--p-md-on-surface-variant);
    }

    .tb-pdf-thumb--current .tb-pdf-thumb__num {
      color: var(--p-md-primary);
      font-weight: 600;
    }

    .tb-pdf-thumb--selected .tb-pdf-thumb__num {
      color: var(--p-md-on-primary-container);
      font-weight: 600;
    }
  `,
})
export class PdfThumbnails {
  protected readonly t = T.viewer;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly document = input.required<PdfDocument>();
  readonly engine = input.required<PdfEngine>();
  readonly numPages = input.required<number>();
  readonly currentPage = input(0);
  readonly selectedPages = input.required<ReadonlySet<number>>();
  readonly mode = input<'rail' | 'grid'>('rail');
  /** `'open'` jumps to the clicked page (viewer); `'select'` toggles its selection with Shift support (picker). */
  readonly clickAction = input<'open' | 'select'>('open');

  readonly pageSelect = output<number>();
  readonly pageToggle = output<PdfPageToggleEvent>();

  private readonly canvases = viewChildren<ElementRef<HTMLCanvasElement>>('thumbCanvas');
  private readonly thumbItems = viewChildren<ElementRef<HTMLElement>>('thumbItem');
  protected readonly pageNumbers = computed(() =>
    Array.from({ length: Math.max(0, this.numPages()) }, (_, index) => index + 1),
  );

  private readonly activeTasks = new Map<number, PdfRenderTask>();
  private readonly renderedPages = new Set<number>();
  private observer: IntersectionObserver | null = null;
  private readonly destroyed = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed.set(true);
      this.teardown();
    });

    effect(() => {
      const doc = this.document();
      const mode = this.mode();
      const canvasRefs = this.canvases();
      untracked(() => {
        this.teardown();
        this.observeOrRender(doc, mode, canvasRefs);
      });
    });

    effect(() => {
      const mode = this.mode();
      const page = this.currentPage();
      const items = this.thumbItems();
      if (mode !== 'rail' || !Number.isInteger(page) || page < 1) return;
      const target = items.find(
        (ref) => Number(ref.nativeElement.dataset['page']) === page,
      )?.nativeElement;
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  }

  protected onCardClick(page: number, event: MouseEvent): void {
    if (this.clickAction() === 'select') {
      this.pageToggle.emit({ page, shiftKey: event.shiftKey });
    } else {
      this.pageSelect.emit(page);
    }
  }

  protected onToggle(page: number, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.pageToggle.emit({ page, shiftKey: event.shiftKey });
  }

  private teardown(): void {
    this.observer?.disconnect();
    this.observer = null;
    for (const task of this.activeTasks.values()) {
      task.cancel();
    }
    this.activeTasks.clear();
    this.renderedPages.clear();
  }

  private observeOrRender(
    doc: PdfDocument,
    mode: 'rail' | 'grid',
    canvasRefs: readonly ElementRef<HTMLCanvasElement>[],
  ): void {
    if (canvasRefs.length === 0) return;

    if (typeof IntersectionObserver === 'function') {
      const byElement = new Map<Element, { page: number; canvas: HTMLCanvasElement }>();
      this.observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const target = byElement.get(entry.target);
            if (!target) continue;
            this.observer?.unobserve(entry.target);
            void this.renderPage(doc, target.page, target.canvas, mode);
          }
        },
        { root: this.host.nativeElement, rootMargin: '200px 0px' },
      );

      for (const ref of canvasRefs) {
        const canvas = ref.nativeElement;
        const page = Number(canvas.dataset['page']);
        if (!Number.isInteger(page) || page < 1) continue;
        byElement.set(canvas, { page, canvas });
        this.observer.observe(canvas);
      }
      return;
    }

    const limit = Math.min(canvasRefs.length, FALLBACK_RENDER_LIMIT);
    for (let i = 0; i < limit; i++) {
      const canvas = canvasRefs[i]?.nativeElement;
      if (!canvas) continue;
      const page = Number(canvas.dataset['page']);
      if (Number.isInteger(page) && page >= 1) {
        void this.renderPage(doc, page, canvas, mode);
      }
    }
  }

  private async renderPage(
    doc: PdfDocument,
    pageNumber: number,
    canvas: HTMLCanvasElement,
    mode: 'rail' | 'grid',
  ): Promise<void> {
    if (
      this.destroyed() ||
      this.renderedPages.has(pageNumber) ||
      this.activeTasks.has(pageNumber)
    ) {
      return;
    }
    try {
      const page = await doc.getPage(pageNumber);
      if (this.destroyed() || this.document() !== doc) return;
      const base = page.getViewport({ scale: 1 });
      const targetWidth = mode === 'grid' ? GRID_THUMB_WIDTH : RAIL_THUMB_WIDTH;
      const scale = base.width > 0 ? targetWidth / base.width : 0.25;
      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      canvas.style.width = `${String(Math.floor(viewport.width))}px`;
      canvas.style.height = `${String(Math.floor(viewport.height))}px`;

      const task = page.render({
        canvas,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      this.activeTasks.set(pageNumber, task);
      await task.promise;
      this.activeTasks.delete(pageNumber);
      this.renderedPages.add(pageNumber);
    } catch (error: unknown) {
      this.activeTasks.delete(pageNumber);
      if (!this.engine().isCancelledError(error)) {
        // Ignore individual thumbnail render failures so the rest of the rail stays usable.
      }
    }
  }
}
