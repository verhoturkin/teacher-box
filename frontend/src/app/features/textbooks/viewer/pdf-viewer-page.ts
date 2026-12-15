import { DOCUMENT, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ButtonDirective, ButtonIcon, ButtonLabel } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { Tooltip } from 'primeng/tooltip';
import { AuthService } from '@core/auth/auth.service';
import { quietContext } from '@core/http/api-error.interceptor';
import { FileSaver } from '@shared/files/file-saver';
import { SHARED_T } from '@shared/i18n/texts';
import { Busy } from '@shared/ui/busy';
import { EmptyState } from '@shared/ui/empty-state';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { TextbooksApi, textbookFileUrl } from '../data-access/textbooks-api';
import { Textbook } from '../data-access/textbooks.models';
import { T } from '../i18n/texts';
import {
  PdfDocument,
  PdfEngine,
  PdfLoader,
  PdfLoadingTask,
  PdfRenderTask,
  PdfTextLayerTask,
} from './pdf-loader';
import { PdfSearchMatch, highlightTextLayer, searchDocumentText } from './pdf-search';
import { PdfPageSelection } from './pdf-selection';
import { PdfPageToggleEvent, PdfThumbnails } from './pdf-thumbnails';

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;
const FIT_HORIZONTAL_PADDING = 48;

type ViewerMode = 'page' | 'grid';
type ViewerOutcome = 'ready' | 'not-found' | 'not-pdf';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseInitialPage(raw: string | undefined, total: number): number {
  if (raw === undefined || total < 1) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return 1;
  return clamp(parsed, 1, total);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Full-screen teacher PDF viewer (`/teacher/textbooks/:id`, ADR-0078, 497.2): streams the PDF via
 * lazy `pdfjs-dist`, renders HiDPI pages with a selectable `TextLayer`, supports full-document
 * search (`Ctrl+F`), collapsible thumbnail rail, page-grid mode and Shift-click page selection.
 */
@Component({
  selector: 'tb-pdf-viewer-page',
  imports: [
    RouterLink,
    ButtonDirective,
    ButtonIcon,
    ButtonLabel,
    InputText,
    Tooltip,
    EmptyState,
    LoadStateView,
    PdfThumbnails,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tb-pdf-page">
      <header class="tb-pdf-page__bar">
        <div class="tb-pdf-page__bar-start">
          @if (returnable) {
            <button pButton type="button" [text]="true" severity="secondary" (click)="back()">
              <i pButtonIcon class="tb-i tb-i-arrow_back" aria-hidden="true"></i>
              <span pButtonLabel>{{ backLabel }}</span>
            </button>
          } @else {
            <a
              pButton
              [text]="true"
              severity="secondary"
              [routerLink]="['/teacher/materials']"
              [queryParams]="{ tab: 'textbooks' }"
            >
              <i pButtonIcon class="tb-i tb-i-arrow_back" aria-hidden="true"></i>
              <span pButtonLabel>{{ backLabel }}</span>
            </a>
          }
          <h1 class="tb-pdf-page__title">{{ textbook()?.title ?? t.textbook }}</h1>
        </div>

        @if (pdfDoc() !== null && numPages() > 0) {
          <div class="tb-pdf-page__controls">
            <div class="tb-pdf-page__group">
              <button
                pButton
                type="button"
                [text]="true"
                [rounded]="true"
                severity="secondary"
                [disabled]="currentPage() <= 1"
                [pTooltip]="t.previousPage"
                [attr.aria-label]="t.previousPage"
                (click)="previousPage()"
              >
                <i pButtonIcon class="tb-i tb-i-chevron_left" aria-hidden="true"></i>
              </button>
              <div class="tb-pdf-page__pager">
                <input
                  #pageInput
                  pInputText
                  type="text"
                  inputmode="numeric"
                  class="tb-pdf-page__page-input"
                  [attr.aria-label]="t.pageInput"
                  [value]="pageInputValue()"
                  (input)="onPageInput($event)"
                  (keydown.enter)="commitPageInput(pageInput)"
                  (blur)="commitPageInput(pageInput)"
                />
                <span class="tb-pdf-page__page-total">{{ t.ofPages(numPages()) }}</span>
              </div>
              <button
                pButton
                type="button"
                [text]="true"
                [rounded]="true"
                severity="secondary"
                [disabled]="currentPage() >= numPages()"
                [pTooltip]="t.nextPage"
                [attr.aria-label]="t.nextPage"
                (click)="nextPage()"
              >
                <i pButtonIcon class="tb-i tb-i-chevron_right" aria-hidden="true"></i>
              </button>
            </div>

            <div class="tb-pdf-page__group">
              <button
                pButton
                type="button"
                [text]="true"
                [rounded]="true"
                severity="secondary"
                [disabled]="scale() <= zoomMin"
                [pTooltip]="t.zoomOut"
                [attr.aria-label]="t.zoomOut"
                (click)="zoomOut()"
              >
                <i pButtonIcon class="tb-i tb-i-remove" aria-hidden="true"></i>
              </button>
              <span class="tb-pdf-page__zoom-label" role="status">{{
                t.zoomLevel(zoomPercent())
              }}</span>
              <button
                pButton
                type="button"
                [text]="true"
                [rounded]="true"
                severity="secondary"
                [disabled]="scale() >= zoomMax"
                [pTooltip]="t.zoomIn"
                [attr.aria-label]="t.zoomIn"
                (click)="zoomIn()"
              >
                <i pButtonIcon class="tb-i tb-i-add" aria-hidden="true"></i>
              </button>
              <button
                pButton
                type="button"
                [text]="true"
                [rounded]="true"
                severity="secondary"
                [pTooltip]="t.fitWidth"
                [attr.aria-label]="t.fitWidth"
                (click)="fitWidth()"
              >
                <i pButtonIcon class="tb-i tb-i-open_in_full" aria-hidden="true"></i>
              </button>
            </div>
          </div>

          <div class="tb-pdf-page__bar-end">
            <button
              pButton
              type="button"
              [text]="!searchOpen()"
              [rounded]="true"
              severity="secondary"
              [pTooltip]="t.search"
              [attr.aria-label]="t.search"
              [attr.aria-pressed]="searchOpen()"
              (click)="toggleSearch()"
            >
              <i pButtonIcon class="tb-i tb-i-search" aria-hidden="true"></i>
            </button>
            <button
              pButton
              type="button"
              [text]="!railOpen() || viewMode() === 'grid'"
              [rounded]="true"
              severity="secondary"
              [disabled]="viewMode() === 'grid'"
              [pTooltip]="t.toggleRail"
              [attr.aria-label]="t.toggleRail"
              [attr.aria-pressed]="railOpen() && viewMode() === 'page'"
              (click)="toggleRail()"
            >
              <i pButtonIcon class="tb-i tb-i-view_list" aria-hidden="true"></i>
            </button>
            <button
              pButton
              type="button"
              [text]="viewMode() !== 'grid'"
              [rounded]="true"
              severity="secondary"
              [pTooltip]="viewMode() === 'grid' ? t.pageView : t.gridView"
              [attr.aria-label]="viewMode() === 'grid' ? t.pageView : t.gridView"
              [attr.aria-pressed]="viewMode() === 'grid'"
              (click)="toggleGrid()"
            >
              <i pButtonIcon class="tb-i tb-i-grid_view" aria-hidden="true"></i>
            </button>
            <button
              pButton
              type="button"
              [text]="true"
              [rounded]="true"
              severity="secondary"
              [loading]="busy.is('download')"
              [pTooltip]="t.download"
              [attr.aria-label]="t.download"
              (click)="download()"
            >
              <i pButtonIcon class="tb-i tb-i-download" aria-hidden="true"></i>
            </button>
          </div>
        }
      </header>

      @if (searchOpen() && pdfDoc() !== null) {
        <div class="tb-pdf-page__search" role="search" [attr.aria-label]="t.searchLabel">
          <input
            #searchInput
            pInputText
            type="search"
            class="tb-pdf-page__search-input"
            [placeholder]="t.searchPlaceholder"
            [attr.aria-label]="t.searchLabel"
            [value]="searchQuery()"
            (input)="onSearchInput($event)"
            (keydown.enter)="onSearchEnter($event, false)"
            (keydown.shift.enter)="onSearchEnter($event, true)"
            (keydown.escape)="closeSearch()"
          />
          <span class="tb-pdf-page__search-status" role="status">{{ searchStatusText() }}</span>
          <button
            pButton
            type="button"
            [text]="true"
            [rounded]="true"
            severity="secondary"
            [disabled]="searchMatches().length === 0"
            [pTooltip]="t.previousMatch"
            [attr.aria-label]="t.previousMatch"
            (click)="previousMatch()"
          >
            <i pButtonIcon class="tb-i tb-i-expand_less" aria-hidden="true"></i>
          </button>
          <button
            pButton
            type="button"
            [text]="true"
            [rounded]="true"
            severity="secondary"
            [disabled]="searchMatches().length === 0"
            [pTooltip]="t.nextMatch"
            [attr.aria-label]="t.nextMatch"
            (click)="nextMatch()"
          >
            <i pButtonIcon class="tb-i tb-i-expand_more" aria-hidden="true"></i>
          </button>
          <button
            pButton
            type="button"
            [text]="true"
            [rounded]="true"
            severity="secondary"
            [pTooltip]="t.closeSearch"
            [attr.aria-label]="t.closeSearch"
            (click)="closeSearch()"
          >
            <i pButtonIcon class="tb-i tb-i-close" aria-hidden="true"></i>
          </button>
        </div>
      }

      <main class="tb-pdf-page__body">
        <tb-load-state [state]="state" [what]="t.what" (retry)="load()">
          @switch (outcome()) {
            @case ('not-found') {
              <div class="tb-pdf-page__empty">
                <tb-empty-state
                  icon="tb-i-explore"
                  [title]="t.notFoundTitle"
                  [hint]="t.notFoundHint"
                />
              </div>
            }
            @case ('not-pdf') {
              <div class="tb-pdf-page__empty">
                <tb-empty-state icon="tb-i-draft" [title]="t.notPdfTitle" [hint]="t.notPdfHint">
                  <button
                    pButton
                    type="button"
                    severity="secondary"
                    [loading]="busy.is('download')"
                    (click)="download()"
                  >
                    <i pButtonIcon class="tb-i tb-i-download" aria-hidden="true"></i>
                    <span pButtonLabel>{{ t.download }}</span>
                  </button>
                </tb-empty-state>
              </div>
            }
            @case ('ready') {
              @if (pdfDoc(); as doc) {
                @if (pdfEngine(); as engine) {
                  @if (viewMode() === 'grid') {
                    <tb-pdf-thumbnails
                      class="tb-pdf-page__grid"
                      mode="grid"
                      [document]="doc"
                      [engine]="engine"
                      [numPages]="numPages()"
                      [currentPage]="currentPage()"
                      [selectedPages]="selection.selected()"
                      (pageSelect)="openPageFromGrid($event)"
                      (pageToggle)="onPageToggle($event)"
                    />
                  } @else {
                    <div class="tb-pdf-page__workspace">
                      @if (railOpen()) {
                        <aside class="tb-pdf-page__rail">
                          <tb-pdf-thumbnails
                            mode="rail"
                            [document]="doc"
                            [engine]="engine"
                            [numPages]="numPages()"
                            [currentPage]="currentPage()"
                            [selectedPages]="selection.selected()"
                            (pageSelect)="goToPage($event)"
                            (pageToggle)="onPageToggle($event)"
                          />
                        </aside>
                      }
                      <div #stage class="tb-pdf-page__stage">
                        <div class="tb-pdf-page__sheet">
                          <canvas #pageCanvas class="tb-pdf-page__canvas"></canvas>
                          <div
                            #textLayer
                            class="tb-pdf-page__text-layer textLayer"
                            [style.--total-scale-factor]="renderedScale()"
                          ></div>
                        </div>
                      </div>
                    </div>
                  }
                }
              }
            }
          }
        </tb-load-state>
      </main>
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100dvh;
    }

    .tb-pdf-page {
      display: flex;
      flex-direction: column;
      height: 100%;
      background: var(--p-md-surface);
    }

    .tb-pdf-page__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--tb-space-2) var(--tb-space-3);
      padding: var(--tb-space-1-5) var(--tb-space-2);
      border-bottom: 1px solid var(--p-md-outline-variant);
      background: var(--p-md-surface-container);
    }

    .tb-pdf-page__bar-start {
      display: flex;
      align-items: center;
      gap: var(--tb-space-2);
      flex: 1 1 12rem;
      min-width: 0;
    }

    .tb-pdf-page__title {
      flex: 1 1 8rem;
      min-width: 0;
      margin: 0;
      overflow: hidden;
      font: var(--tb-type-title-m);
      letter-spacing: var(--tb-tracking-title-m);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tb-pdf-page__controls,
    .tb-pdf-page__bar-end {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--tb-space-1);
    }

    .tb-pdf-page__group {
      display: inline-flex;
      align-items: center;
      gap: var(--tb-space-1);
    }

    .tb-pdf-page__pager {
      display: inline-flex;
      align-items: center;
      gap: var(--tb-space-1-5);
    }

    .tb-pdf-page__page-input {
      width: 3.5rem;
      text-align: center;
      padding: var(--tb-space-1) var(--tb-space-1-5);
      font: var(--tb-type-body-m);
      letter-spacing: var(--tb-tracking-body-m);
    }

    .tb-pdf-page__page-total,
    .tb-pdf-page__zoom-label,
    .tb-pdf-page__search-status {
      color: var(--p-md-on-surface-variant);
      font: var(--tb-type-body-m);
      letter-spacing: var(--tb-tracking-body-m);
      white-space: nowrap;
    }

    .tb-pdf-page__zoom-label {
      min-width: 3.25rem;
      text-align: center;
    }

    .tb-pdf-page__search {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--tb-space-2);
      padding: var(--tb-space-2) var(--tb-space-3);
      border-bottom: 1px solid var(--p-md-outline-variant);
      background: var(--p-md-surface-container-low);
    }

    .tb-pdf-page__search-input {
      width: min(22rem, 100%);
    }

    .tb-pdf-page__body {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }

    .tb-pdf-page__empty {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 1;
      padding: var(--tb-space-6);
    }

    .tb-pdf-page__grid {
      flex: 1;
      min-height: 0;
    }

    .tb-pdf-page__workspace {
      display: flex;
      flex: 1;
      min-height: 0;
    }

    .tb-pdf-page__rail {
      flex: 0 0 auto;
      min-height: 0;
    }

    .tb-pdf-page__stage {
      flex: 1;
      min-width: 0;
      min-height: 0;
      overflow: auto;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding: var(--tb-space-6);
      background: var(--p-md-surface-container-lowest);
    }

    .tb-pdf-page__sheet {
      position: relative;
      flex: 0 0 auto;
      background: var(--p-md-surface);
      border: 1px solid var(--p-md-outline-variant);
      border-radius: var(--tb-shape-xs);
      box-shadow: var(--tb-elevation-1);
    }

    .tb-pdf-page__canvas {
      display: block;
    }

    /* PDF.js v5 TextLayer alignment rules (DOM spans are created outside Angular templates). */
    .tb-pdf-page__text-layer {
      position: absolute;
      inset: 0;
      overflow: clip;
      opacity: 1;
      line-height: 1;
      text-align: initial;
      transform-origin: 0 0;
      --min-font-size: 1;
      --text-scale-factor: calc(var(--total-scale-factor, 1) * var(--min-font-size));
      --min-font-size-inv: calc(1 / var(--min-font-size));
    }

    :host ::ng-deep .tb-pdf-page__text-layer :is(span, br) {
      color: transparent;
      position: absolute;
      white-space: pre;
      cursor: text;
      transform-origin: 0% 0%;
      user-select: text;
    }

    :host ::ng-deep .tb-pdf-page__text-layer > :not(.markedContent),
    :host ::ng-deep .tb-pdf-page__text-layer .markedContent span:not(.markedContent) {
      z-index: 1;
      --font-height: 0;
      font-size: calc(var(--text-scale-factor) * var(--font-height));
      --scale-x: 1;
      --rotate: 0deg;
      transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv));
    }

    :host ::ng-deep .tb-pdf-page__text-layer .markedContent {
      display: contents;
    }

    :host ::ng-deep .tb-pdf-page__text-layer .tb-pdf-match {
      color: transparent;
      border-radius: var(--tb-shape-xs);
      background: color-mix(in srgb, var(--p-md-tertiary) 35%, transparent);
    }

    :host ::ng-deep .tb-pdf-page__text-layer .tb-pdf-match--active {
      background: color-mix(in srgb, var(--p-md-primary) 45%, transparent);
      outline: 2px solid var(--p-md-primary);
    }
  `,
})
export class PdfViewerPage implements OnInit {
  protected readonly t = T.viewer;
  protected readonly zoomMin = ZOOM_MIN;
  protected readonly zoomMax = ZOOM_MAX;

  private readonly api = inject(TextbooksApi);
  private readonly auth = inject(AuthService);
  private readonly pdfLoader = inject(PdfLoader);
  private readonly fileSaver = inject(FileSaver);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);

  /** Route param `:id`. */
  readonly id = input.required<string>();
  /** Optional initial page from `?page=N`. */
  readonly page = input<string | undefined>(undefined);

  protected readonly returnable =
    (this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation())
      ?.previousNavigation != null;
  protected readonly backLabel = this.returnable ? SHARED_T.common.back : T.viewer.backToTextbooks;

  protected readonly state = new LoadState();
  protected readonly busy = new Busy();
  protected readonly outcome = signal<ViewerOutcome>('ready');
  protected readonly textbook = signal<Textbook | null>(null);
  protected readonly pdfEngine = signal<PdfEngine | null>(null);
  protected readonly pdfDoc = signal<PdfDocument | null>(null);
  protected readonly numPages = signal(0);
  protected readonly currentPage = signal(1);
  protected readonly pageInputValue = signal('1');
  protected readonly scale = signal(1);
  protected readonly renderedScale = signal(1);
  protected readonly zoomPercent = computed(() => Math.round(this.scale() * 100));
  protected readonly viewMode = signal<ViewerMode>('page');
  protected readonly railOpen = signal(true);

  /** Multi-page selection state (exposed for 497.3 floating action bar). */
  readonly selection = new PdfPageSelection();

  protected readonly searchOpen = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly searching = signal(false);
  protected readonly searchMatches = signal<readonly PdfSearchMatch[]>([]);
  protected readonly activeMatchIndex = signal(0);
  protected readonly searchStatusText = computed(() => {
    if (this.searching()) return this.t.searching;
    if (this.searchQuery().trim().length === 0) return '';
    const total = this.searchMatches().length;
    if (total === 0) return this.t.noMatches;
    return this.t.matchCount(this.activeMatchIndex() + 1, total);
  });

  private readonly stageRef = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('pageCanvas');
  private readonly textLayerRef = viewChild<ElementRef<HTMLElement>>('textLayer');
  private readonly searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  private loadingTask: PdfLoadingTask | null = null;
  private activeRenderTask: PdfRenderTask | null = null;
  private activeTextLayerTask: PdfTextLayerTask | null = null;
  private lastTextDivs: readonly HTMLElement[] = [];
  private lastTextOriginals: readonly string[] = [];
  private currentBaseWidth = 0;
  private pageTexts: Map<number, string> | null = null;
  private textExtractPromise: Promise<Map<number, string>> | null = null;
  private loadGeneration = 0;
  private renderGeneration = 0;
  private searchGeneration = 0;
  private readonly destroyed = signal(false);

  private readonly onKeydown = (event: KeyboardEvent): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      if (this.pdfDoc() !== null) {
        event.preventDefault();
        this.openSearch();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (this.searchOpen()) {
        event.preventDefault();
        this.closeSearch();
      } else if (this.viewMode() === 'grid') {
        event.preventDefault();
        this.viewMode.set('page');
      }
      return;
    }
    if (this.pdfDoc() === null || this.viewMode() !== 'page' || isEditableTarget(event.target)) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.previousPage();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextPage();
    }
  };

  constructor() {
    this.document.addEventListener('keydown', this.onKeydown);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed.set(true);
      this.document.removeEventListener('keydown', this.onKeydown);
      this.cancelActiveRender();
      void this.destroyDocument();
    });

    effect(() => {
      const doc = this.pdfDoc();
      const engine = this.pdfEngine();
      const pageNumber = this.currentPage();
      const scale = this.scale();
      const mode = this.viewMode();
      const canvas = this.canvasRef()?.nativeElement;
      const textLayer = this.textLayerRef()?.nativeElement;
      if (doc === null || engine === null || mode !== 'page' || !canvas || !textLayer) {
        return;
      }
      untracked(() => {
        void this.renderCurrentPage(doc, engine, pageNumber, scale, canvas, textLayer);
      });
    });

    effect(() => {
      const query = this.searchQuery();
      const matches = this.searchMatches();
      const activeIdx = this.activeMatchIndex();
      const page = this.currentPage();
      untracked(() => {
        this.applyHighlights(query, matches, activeIdx, page);
      });
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const generation = ++this.loadGeneration;
    this.cancelActiveRender();
    void this.destroyDocument();
    this.selection.clear();
    this.searchMatches.set([]);
    this.activeMatchIndex.set(0);

    this.api
      .list(quietContext())
      .pipe(this.state.track())
      .subscribe((list) => {
        if (this.destroyed() || generation !== this.loadGeneration) return;
        const found = list.find((item) => item.id === this.id()) ?? null;
        this.textbook.set(found);
        if (found === null) {
          this.outcome.set('not-found');
          return;
        }
        if (found.format !== 'PDF') {
          this.outcome.set('not-pdf');
          return;
        }
        this.outcome.set('ready');
        void this.openPdf(found, generation);
      });
  }

  protected back(): void {
    if (this.returnable) {
      this.location.back();
    } else {
      void this.router.navigate(['/teacher/materials'], { queryParams: { tab: 'textbooks' } });
    }
  }

  protected goToPage(pageNumber: number): void {
    const total = this.numPages();
    if (total < 1) return;
    const clamped = clamp(Math.trunc(pageNumber), 1, total);
    this.currentPage.set(clamped);
    this.pageInputValue.set(String(clamped));
  }

  protected previousPage(): void {
    this.goToPage(this.currentPage() - 1);
  }

  protected nextPage(): void {
    this.goToPage(this.currentPage() + 1);
  }

  protected onPageInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.pageInputValue.set(event.target.value);
    }
  }

  protected commitPageInput(inputEl?: HTMLInputElement): void {
    const parsed = Number.parseInt(this.pageInputValue().trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= this.numPages()) {
      this.goToPage(parsed);
    } else {
      const current = String(this.currentPage());
      this.pageInputValue.set(current);
      if (inputEl !== undefined) {
        inputEl.value = current;
      }
    }
  }

  protected zoomIn(): void {
    this.scale.set(clamp(Math.round((this.scale() + ZOOM_STEP) * 100) / 100, ZOOM_MIN, ZOOM_MAX));
  }

  protected zoomOut(): void {
    this.scale.set(clamp(Math.round((this.scale() - ZOOM_STEP) * 100) / 100, ZOOM_MIN, ZOOM_MAX));
  }

  protected fitWidth(): void {
    const stageWidth = this.stageRef()?.nativeElement.clientWidth ?? 0;
    if (stageWidth <= FIT_HORIZONTAL_PADDING || this.currentBaseWidth <= 0) {
      this.scale.set(1);
      return;
    }
    const next = (stageWidth - FIT_HORIZONTAL_PADDING) / this.currentBaseWidth;
    this.scale.set(clamp(Math.round(next * 100) / 100, ZOOM_MIN, ZOOM_MAX));
  }

  protected toggleRail(): void {
    this.railOpen.update((open) => !open);
  }

  protected toggleGrid(): void {
    this.viewMode.update((mode) => (mode === 'grid' ? 'page' : 'grid'));
  }

  protected openPageFromGrid(page: number): void {
    this.goToPage(page);
    this.viewMode.set('page');
  }

  protected onPageToggle(event: PdfPageToggleEvent): void {
    this.selection.toggle(event.page, event.shiftKey);
  }

  protected toggleSearch(): void {
    if (this.searchOpen()) {
      this.closeSearch();
    } else {
      this.openSearch();
    }
  }

  protected openSearch(): void {
    this.searchOpen.set(true);
    queueMicrotask(() => {
      const inputEl = this.searchInputRef()?.nativeElement;
      inputEl?.focus();
      inputEl?.select();
    });
  }

  protected closeSearch(): void {
    this.searchOpen.set(false);
    this.searchQuery.set('');
    this.searchMatches.set([]);
    this.activeMatchIndex.set(0);
    this.searching.set(false);
    this.searchGeneration++;
  }

  protected onSearchInput(event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    const query = event.target.value;
    this.searchQuery.set(query);
    void this.runSearch(query);
  }

  protected onSearchEnter(event: Event, reverse: boolean): void {
    event.preventDefault();
    if (reverse) {
      this.previousMatch();
    } else {
      this.nextMatch();
    }
  }

  protected nextMatch(): void {
    const matches = this.searchMatches();
    if (matches.length === 0) return;
    const next = (this.activeMatchIndex() + 1) % matches.length;
    this.selectMatch(next);
  }

  protected previousMatch(): void {
    const matches = this.searchMatches();
    if (matches.length === 0) return;
    const prev = (this.activeMatchIndex() - 1 + matches.length) % matches.length;
    this.selectMatch(prev);
  }

  protected download(): void {
    const current = this.textbook();
    if (current === null) return;
    this.busy.guard('download', this.api.file(current.id)).subscribe((blob) => {
      this.fileSaver.save(blob, current.filename);
    });
  }

  private async openPdf(textbook: Textbook, generation: number): Promise<void> {
    try {
      const engine = await this.pdfLoader.load();
      if (this.destroyed() || generation !== this.loadGeneration) return;
      this.pdfEngine.set(engine);

      const token = this.auth.accessToken();
      const task = engine.loadDocument({
        url: textbookFileUrl(textbook.id),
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
      const initial = parseInitialPage(this.page(), doc.numPages);
      this.currentPage.set(initial);
      this.pageInputValue.set(String(initial));
    } catch (error: unknown) {
      if (this.destroyed() || generation !== this.loadGeneration) return;
      if (this.pdfEngine()?.isCancelledError(error) === true) return;
      this.state.fail(error);
    }
  }

  private async renderCurrentPage(
    doc: PdfDocument,
    engine: PdfEngine,
    pageNumber: number,
    scale: number,
    canvas: HTMLCanvasElement,
    textLayer: HTMLElement,
  ): Promise<void> {
    const generation = ++this.renderGeneration;
    this.cancelActiveRender();

    try {
      const page = await doc.getPage(pageNumber);
      if (this.destroyed() || generation !== this.renderGeneration) return;

      const baseViewport = page.getViewport({ scale: 1 });
      this.currentBaseWidth = baseViewport.width;
      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      canvas.style.width = `${String(Math.floor(viewport.width))}px`;
      canvas.style.height = `${String(Math.floor(viewport.height))}px`;
      this.renderedScale.set(viewport.scale);

      const renderTask = page.render({
        canvas,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      this.activeRenderTask = renderTask;

      textLayer.replaceChildren();
      const textTask = page.renderTextLayer(textLayer, viewport);
      this.activeTextLayerTask = textTask;

      await Promise.all([renderTask.promise, textTask.promise]);
      if (this.destroyed() || generation !== this.renderGeneration) return;

      this.activeRenderTask = null;
      this.activeTextLayerTask = null;
      this.lastTextDivs = textTask.textDivs;
      this.lastTextOriginals = textTask.textDivs.map(
        (div, index) => textTask.textItems[index] ?? div.textContent,
      );
      this.applyHighlights(
        this.searchQuery(),
        this.searchMatches(),
        this.activeMatchIndex(),
        pageNumber,
      );
    } catch (error: unknown) {
      if (this.destroyed() || generation !== this.renderGeneration) return;
      if (engine.isCancelledError(error)) return;
      this.state.fail(error);
    }
  }

  private async runSearch(query: string): Promise<void> {
    const generation = ++this.searchGeneration;
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      this.searching.set(false);
      this.searchMatches.set([]);
      this.activeMatchIndex.set(0);
      return;
    }

    const doc = this.pdfDoc();
    if (doc === null) return;

    this.searching.set(true);
    const texts = await this.ensurePageTexts(doc);
    if (this.destroyed() || generation !== this.searchGeneration) return;

    const matches = searchDocumentText(texts, doc.numPages, trimmed);
    this.searching.set(false);
    this.searchMatches.set(matches);
    this.activeMatchIndex.set(0);

    const first = matches[0];
    if (first !== undefined) {
      if (this.viewMode() === 'grid') {
        this.viewMode.set('page');
      }
      if (first.pageNumber !== this.currentPage()) {
        this.goToPage(first.pageNumber);
      }
    }
  }

  private selectMatch(index: number): void {
    const match = this.searchMatches()[index];
    if (!match) return;
    this.activeMatchIndex.set(index);
    if (this.viewMode() === 'grid') {
      this.viewMode.set('page');
    }
    if (match.pageNumber !== this.currentPage()) {
      this.goToPage(match.pageNumber);
    }
  }

  private applyHighlights(
    query: string,
    matches: readonly PdfSearchMatch[],
    activeIndex: number,
    pageNumber: number,
  ): void {
    if (this.lastTextDivs.length === 0) return;
    const active = matches[activeIndex];
    const activeOnPage = active?.pageNumber === pageNumber ? active.matchIndexOnPage : null;
    highlightTextLayer(this.lastTextDivs, this.lastTextOriginals, query, activeOnPage);
  }

  private ensurePageTexts(doc: PdfDocument): Promise<Map<number, string>> {
    if (this.pageTexts !== null) {
      return Promise.resolve(this.pageTexts);
    }
    this.textExtractPromise ??= (async () => {
      const texts = new Map<number, string>();
      for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
        if (this.destroyed() || this.pdfDoc() !== doc) break;
        const page = await doc.getPage(pageNumber);
        texts.set(pageNumber, await page.getText());
      }
      if (!this.destroyed() && this.pdfDoc() === doc) {
        this.pageTexts = texts;
      }
      return texts;
    })();
    return this.textExtractPromise;
  }

  private cancelActiveRender(): void {
    this.activeRenderTask?.cancel();
    this.activeRenderTask = null;
    this.activeTextLayerTask?.cancel();
    this.activeTextLayerTask = null;
  }

  private async destroyDocument(): Promise<void> {
    this.pageTexts = null;
    this.textExtractPromise = null;
    this.lastTextDivs = [];
    this.lastTextOriginals = [];
    const task = this.loadingTask;
    this.loadingTask = null;
    if (task !== null) {
      await task.destroy().catch(() => undefined);
    }
    const doc = this.pdfDoc();
    this.pdfDoc.set(null);
    this.numPages.set(0);
    if (doc !== null) {
      await doc.destroy().catch(() => undefined);
    }
  }
}
