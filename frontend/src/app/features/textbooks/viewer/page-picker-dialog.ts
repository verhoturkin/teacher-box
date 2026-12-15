import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Button } from 'primeng/button';
import { AuthService } from '@core/auth/auth.service';
import { SHARED_T } from '@shared/i18n/texts';
import { DialogFooter, TbDialog } from '@shared/ui/dialog/dialog';
import { openedOnce } from '@shared/ui/dialog/opened-once';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { textbookFileUrl } from '../data-access/textbooks-api';
import { T } from '../i18n/texts';
import { MAX_BOUND_PAGES, parsePages } from '../page-ranges';
import { PdfDocument, PdfEngine, PdfLoader, PdfLoadingTask } from './pdf-loader';
import { PdfPageSelection } from './pdf-selection';
import { PdfPageToggleEvent, PdfThumbnails } from './pdf-thumbnails';

/**
 * Reusable visual PDF page picker (ADR-0078, 498.2): streams thumbnails lazily via `PdfLoader`,
 * supports checkbox and `Shift`-click range selection, pre-selects `initialPages`, enforces
 * `maxPages`, and emits the normalized `PageRanges` string (or `''` when cleared).
 */
@Component({
  selector: 'tb-page-picker-dialog',
  imports: [Button, LoadStateView, TbDialog, DialogFooter, PdfThumbnails],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (built()) {
      <tb-dialog
        kind="form"
        width="wide"
        [(visible)]="visible"
        [headline]="dialogHeadline()"
        [confirmLabel]="null"
        [cancelLabel]="null"
        [error]="limitError()"
      >
        <div class="tb-page-picker__body">
          <p class="tb-page-picker__hint">{{ t.hint }}</p>
          <tb-load-state
            class="tb-page-picker__load"
            [state]="state()"
            [what]="t.what"
            (retry)="load()"
          >
            @if (pdfDoc(); as doc) {
              @if (pdfEngine(); as engine) {
                <tb-pdf-thumbnails
                  class="tb-page-picker__grid"
                  mode="grid"
                  clickAction="select"
                  [document]="doc"
                  [engine]="engine"
                  [numPages]="numPages()"
                  [selectedPages]="selection.selected()"
                  (pageToggle)="onPageToggle($event)"
                />
              }
            }
          </tb-load-state>
        </div>
        <ng-template tbDialogFooter>
          <div class="tb-page-picker__footer">
            <span class="tb-page-picker__summary" role="status">{{ summary() }}</span>
            <div class="tb-page-picker__actions">
              <p-button
                [label]="t.clear"
                severity="secondary"
                [text]="true"
                [disabled]="selection.count() === 0"
                (onClick)="selection.clear()"
              />
              <p-button
                [label]="c.cancel"
                severity="secondary"
                [text]="true"
                (onClick)="cancel()"
              />
              <p-button
                [label]="t.apply"
                [disabled]="overLimit() || !state().ready()"
                (onClick)="apply()"
              />
            </div>
          </div>
        </ng-template>
      </tb-dialog>
    }
  `,
  styles: `
    .tb-page-picker__body {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: var(--tb-space-3);
      min-height: 0;
    }

    .tb-page-picker__hint {
      margin: 0;
      color: var(--p-md-on-surface-variant);
      font: var(--tb-type-body-m);
      letter-spacing: var(--tb-tracking-body-m);
    }

    .tb-page-picker__load {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }

    .tb-page-picker__grid {
      flex: 1;
      min-height: 16rem;
      max-height: min(68dvh, 46rem);
      border: 1px solid var(--p-md-outline-variant);
      border-radius: var(--tb-shape-lg);
    }

    .tb-page-picker__footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--tb-space-3);
      width: 100%;
    }

    .tb-page-picker__summary {
      color: var(--p-md-on-surface);
      font: var(--tb-type-label-l-emphasized);
      letter-spacing: var(--tb-tracking-label-l-emphasized);
    }

    .tb-page-picker__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--tb-space-2);
    }
  `,
})
export class PagePickerDialog {
  protected readonly c = SHARED_T.common;
  protected readonly t = T.pagePicker;
  private readonly pdfLoader = inject(PdfLoader);
  private readonly auth = inject(AuthService);

  readonly visible = model(false);
  /** Built when first opened (`openedOnce`): hidden, its dialog is not mounted with the page. */
  protected readonly built = openedOnce(this.visible);
  readonly textbookId = input<string | null>(null);
  readonly title = input<string>('');
  readonly pageCount = input<number | null>(null);
  /** Pre-selected pages string (e.g. `12-14, 20`); empty selects none. */
  readonly initialPages = input<string>('');
  /** Most pages that may be selected at once (e.g. `30` for boards, `500` for bindings). */
  readonly maxPages = input<number>(MAX_BOUND_PAGES);

  /** Emits the normalized `PageRanges` string (e.g. `1-3, 7`), or `''` when cleared. */
  readonly picked = output<string>();

  readonly selection = new PdfPageSelection();
  protected readonly state = signal(new LoadState());
  protected readonly pdfEngine = signal<PdfEngine | null>(null);
  protected readonly pdfDoc = signal<PdfDocument | null>(null);
  protected readonly numPages = signal(0);

  protected readonly dialogHeadline = computed(() => this.title().trim() || this.t.title);
  protected readonly overLimit = computed(() => this.selection.count() > this.maxPages());
  protected readonly limitError = computed(() =>
    this.overLimit() ? this.t.tooMany(this.selection.count(), this.maxPages()) : null,
  );
  protected readonly summary = computed(() =>
    this.selection.count() > 0 ? this.t.selected(this.selection.ranges()) : this.t.wholeTextbook,
  );

  private loadingTask: PdfLoadingTask | null = null;
  private loadGeneration = 0;
  private readonly destroyed = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed.set(true);
      this.loadGeneration++;
      void this.destroyDocument();
    });

    effect(() => {
      const open = this.visible();
      const id = this.textbookId();
      untracked(() => {
        if (open && id !== null) {
          this.syncInitialSelection();
          this.load();
        } else {
          this.loadGeneration++;
          void this.destroyDocument();
        }
      });
    });
  }

  load(): void {
    const id = this.textbookId();
    if (id === null) return;
    const generation = ++this.loadGeneration;
    this.state.set(new LoadState());
    void this.destroyDocument();
    void this.openPdf(id, generation);
  }

  protected onPageToggle(event: PdfPageToggleEvent): void {
    this.selection.toggle(event.page, event.shiftKey);
  }

  protected apply(): void {
    if (this.overLimit() || !this.state().ready()) return;
    this.picked.emit(this.selection.ranges());
    this.visible.set(false);
  }

  protected cancel(): void {
    this.visible.set(false);
  }

  private syncInitialSelection(): void {
    const raw = this.initialPages().trim();
    if (raw === '') {
      this.selection.clear();
      return;
    }
    const parsed = parsePages(raw, this.pageCount(), Math.max(this.maxPages(), MAX_BOUND_PAGES));
    if (parsed !== null) {
      this.selection.set(parsed.pages);
    } else {
      this.selection.clear();
    }
  }

  private async openPdf(textbookId: string, generation: number): Promise<void> {
    try {
      const engine = await this.pdfLoader.load();
      if (this.destroyed() || generation !== this.loadGeneration) return;
      this.pdfEngine.set(engine);

      const token = this.auth.accessToken();
      const task = engine.loadDocument({
        url: textbookFileUrl(textbookId),
        httpHeaders: token !== null ? { Authorization: `Bearer ${token}` } : undefined,
      });
      this.loadingTask = task;

      const doc = await task.promise;
      if (this.destroyed() || generation !== this.loadGeneration) {
        await doc.destroy();
        return;
      }
      this.loadingTask = null;
      this.pdfDoc.set(doc);
      this.numPages.set(doc.numPages);

      const clamped = this.selection.pages().filter((page) => page <= doc.numPages);
      if (clamped.length !== this.selection.count()) {
        this.selection.set(clamped);
      }
      this.state().done();
    } catch (error: unknown) {
      if (this.destroyed() || generation !== this.loadGeneration) return;
      if (this.pdfEngine()?.isCancelledError(error) === true) return;
      this.state().fail(error);
    }
  }

  private async destroyDocument(): Promise<void> {
    const task = this.loadingTask;
    this.loadingTask = null;
    if (task !== null) {
      try {
        await task.destroy();
      } catch {
        // Ignore cancellation errors during teardown.
      }
    }
    const doc = this.pdfDoc();
    this.pdfDoc.set(null);
    this.numPages.set(0);
    if (doc !== null) {
      try {
        await doc.destroy();
      } catch {
        // Ignore teardown errors.
      }
    }
  }
}
