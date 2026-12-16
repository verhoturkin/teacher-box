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
  viewChildren,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonDirective, ButtonIcon, ButtonLabel } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { SelectButton } from 'primeng/selectbutton';
import { Tooltip } from 'primeng/tooltip';
import { AuthService } from '@core/auth/auth.service';
import { quietContext } from '@core/http/api-error.interceptor';
import { Snackbar } from '@core/snackbar/snackbar';
import { BoardClipboard, SnippetMaterial, ToBoardDialog } from '@features/boards/parts';
import { FileSaver } from '@shared/files/file-saver';
import { SHARED_T } from '@shared/i18n/texts';
import { Busy } from '@shared/ui/busy';
import { EmptyState } from '@shared/ui/empty-state';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { TextbooksApi, textbookFileUrl } from '../data-access/textbooks-api';
import { Textbook } from '../data-access/textbooks.models';
import { T } from '../i18n/texts';
import { BoardTextbook, TextbookToBoardDialog } from '../teacher/textbook-to-board-dialog';
import { NormalizedCropRect, renderPdfCrop } from './pdf-crop';
import { PdfCropOverlay } from './pdf-crop-overlay';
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
const DEFAULT_PAGE_WIDTH = 595;
const DEFAULT_PAGE_HEIGHT = 842;
const RENDER_ROOT_MARGIN = '600px 0px';
const MAX_RENDERED_PAGES = 15;
const EVICT_DISTANCE = 6;
const PROGRAMMATIC_SCROLL_MS = 600;

type ViewerMode = 'page' | 'grid';
type InteractionMode = 'text' | 'snippet';
type ViewerOutcome = 'ready' | 'not-found' | 'not-pdf';

interface PageSize {
  readonly width: number;
  readonly height: number;
}

interface RenderedPageState {
  readonly scale: number;
  readonly textDivs: readonly HTMLElement[];
  readonly textOriginals: readonly string[];
}

interface ActivePageTasks {
  readonly scale: number;
  readonly render: PdfRenderTask;
  readonly text: PdfTextLayerTask;
  readonly done: Promise<unknown>;
}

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
 * lazy `pdfjs-dist`, renders HiDPI pages in continuous vertical scroll with selectable `TextLayer`,
 * supports `Ctrl+wheel` and keyboard zoom, full-document search (`Ctrl+F`), collapsible thumbnail
 * rail, page-grid mode, area snippet cropping and Shift-click page selection.
 */
@Component({
  selector: 'tb-pdf-viewer-page',
  imports: [
    FormsModule,
    RouterLink,
    ButtonDirective,
    ButtonIcon,
    ButtonLabel,
    InputText,
    SelectButton,
    Tooltip,
    EmptyState,
    LoadStateView,
    ToBoardDialog,
    TextbookToBoardDialog,
    PdfCropOverlay,
    PdfThumbnails,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tb-pdf-page">
      <div class="tb-pdf-page__top">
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
              <p-selectbutton
                [options]="interactionModes"
                optionLabel="label"
                optionValue="value"
                [allowEmpty]="false"
                [disabled]="viewMode() === 'grid'"
                [ariaLabel]="t.interactionMode"
                [ngModel]="interactionMode()"
                (ngModelChange)="setInteractionMode($event)"
              />
              <button
                pButton
                type="button"
                [text]="!searchOpen()"
                [rounded]="true"
                severity="secondary"
                [class.tb-pdf-page__toggle--active]="searchOpen()"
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
                [class.tb-pdf-page__toggle--active]="railOpen() && viewMode() === 'page'"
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
                [class.tb-pdf-page__toggle--active]="viewMode() === 'grid'"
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
      </div>

      <main class="tb-pdf-page__body">
        <tb-load-state class="tb-pdf-page__load" [state]="state" [what]="t.what" (retry)="load()">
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
                    <div class="tb-pdf-page__grid-view">
                      <div class="tb-pdf-page__grid-bar">
                        <span class="tb-pdf-page__grid-title">{{ t.gridView }}</span>
                        <button
                          pButton
                          type="button"
                          severity="secondary"
                          [rounded]="true"
                          (click)="exitGrid()"
                        >
                          <i pButtonIcon class="tb-i tb-i-arrow_back" aria-hidden="true"></i>
                          <span pButtonLabel>{{ t.backToReading }}</span>
                        </button>
                      </div>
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
                    </div>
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
                        <div class="tb-pdf-page__pages">
                          @for (pageNumber of pageNumbers(); track pageNumber) {
                            <div
                              #pageSlot
                              class="tb-pdf-page__sheet"
                              [attr.data-page]="pageNumber"
                              [style.width.px]="slotWidth(pageNumber)"
                              [style.height.px]="slotHeight(pageNumber)"
                            >
                              <canvas class="tb-pdf-page__canvas"></canvas>
                              <div
                                class="tb-pdf-page__text-layer textLayer"
                                [class.tb-pdf-page__text-layer--inactive]="
                                  interactionMode() === 'snippet'
                                "
                                [style.--total-scale-factor]="pageRenderedScale(pageNumber)"
                              ></div>
                              @if (interactionMode() === 'snippet') {
                                <tb-pdf-crop-overlay
                                  [busy]="snippetBusy()"
                                  [showHint]="
                                    activeCropPage() === null && pageNumber === currentPage()
                                  "
                                  (selectionStart)="onCropStart(pageNumber)"
                                  (toBoard)="sendSnippetToBoard(pageNumber, $event)"
                                  (copySnippet)="copySnippet(pageNumber, $event)"
                                  (cancelled)="onCropCancel()"
                                />
                              }
                            </div>
                          }
                        </div>
                      </div>
                    </div>
                  }
                }
              }
            }
          }
        </tb-load-state>

        @if (selection.count() > 0 && pdfDoc() !== null) {
          <div class="tb-pdf-page__selection-bar" role="toolbar" [attr.aria-label]="t.selectionBar">
            <span class="tb-pdf-page__selection-label">{{
              t.selectedPages(selection.ranges())
            }}</span>
            <button pButton type="button" [rounded]="true" (click)="openPagesToBoard()">
              <i pButtonIcon class="tb-i tb-i-co_present" aria-hidden="true"></i>
              <span pButtonLabel>{{ t.toBoard }}</span>
            </button>
            <button
              pButton
              type="button"
              severity="secondary"
              [rounded]="true"
              (click)="createHomework()"
            >
              <i pButtonIcon class="tb-i tb-i-assignment_add" aria-hidden="true"></i>
              <span pButtonLabel>{{ t.createHomework }}</span>
            </button>
            <button
              pButton
              type="button"
              [text]="true"
              severity="secondary"
              [rounded]="true"
              (click)="selection.clear()"
            >
              <i pButtonIcon class="tb-i tb-i-close" aria-hidden="true"></i>
              <span pButtonLabel>{{ t.clearSelection }}</span>
            </button>
          </div>
        }
      </main>

      <tb-textbook-to-board-dialog
        [(visible)]="pagesToBoardOpen"
        [textbook]="boardTextbook()"
        [initialPages]="selection.ranges() || null"
        [allowVisualPicker]="false"
      />

      <tb-to-board-dialog
        [(visible)]="snippetToBoardOpen"
        [title]="snippetMaterial()?.title ?? ''"
        [snippet]="snippetMaterial()"
        (placed)="onSnippetPlaced()"
      />
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100dvh;
      overflow: hidden;
    }

    .tb-pdf-page {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      height: 100%;
      overflow: hidden;
      background: var(--p-md-surface);
    }

    .tb-pdf-page__top {
      min-width: 0;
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

    .tb-pdf-page__toggle--active {
      background: var(--p-md-secondary-container);
      color: var(--p-md-on-secondary-container);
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
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .tb-pdf-page__load {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      height: 100%;
    }

    .tb-pdf-page__empty {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 1;
      padding: var(--tb-space-6);
    }

    .tb-pdf-page__grid-view {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    .tb-pdf-page__grid-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--tb-space-3);
      padding: var(--tb-space-2) var(--tb-space-4);
      border-bottom: 1px solid var(--p-md-outline-variant);
      background: var(--p-md-surface-container-low);
    }

    .tb-pdf-page__grid-title {
      color: var(--p-md-on-surface);
      font: var(--tb-type-title-s);
      letter-spacing: var(--tb-tracking-title-s);
    }

    .tb-pdf-page__grid {
      flex: 1;
      min-height: 0;
    }

    .tb-pdf-page__workspace {
      display: flex;
      flex: 1;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    .tb-pdf-page__rail {
      flex: 0 0 auto;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    .tb-pdf-page__stage {
      flex: 1;
      min-width: 0;
      min-height: 0;
      height: 100%;
      overflow: auto;
      padding: var(--tb-space-6);
      background: var(--p-md-surface-container-lowest);
    }

    .tb-pdf-page__pages {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--tb-space-5);
      min-width: fit-content;
    }

    .tb-pdf-page__sheet {
      position: relative;
      flex: 0 0 auto;
      scroll-margin-top: var(--tb-space-4);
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

    .tb-pdf-page__text-layer--inactive {
      pointer-events: none;
      user-select: none;
    }

    .tb-pdf-page__selection-bar {
      position: absolute;
      bottom: var(--tb-space-4);
      left: 50%;
      z-index: 20;
      display: inline-flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: center;
      gap: var(--tb-space-2);
      width: max-content;
      max-width: calc(100% - var(--tb-space-8));
      padding: var(--tb-space-2) var(--tb-space-3);
      border: 1px solid var(--p-md-outline-variant);
      border-radius: var(--tb-shape-full);
      background: var(--p-md-surface-container-high);
      box-shadow: var(--tb-elevation-3);
      transform: translateX(-50%);
    }

    .tb-pdf-page__selection-bar button {
      flex-shrink: 0;
      white-space: nowrap;
    }

    .tb-pdf-page__selection-label {
      padding: 0 var(--tb-space-2);
      color: var(--p-md-on-surface);
      font: var(--tb-type-label-l-emphasized);
      letter-spacing: var(--tb-tracking-label-l-emphasized);
      white-space: nowrap;
    }

    @media (max-width: 48rem) {
      .tb-pdf-page__selection-bar {
        flex-wrap: wrap;
        width: calc(100% - var(--tb-space-6));
        border-radius: var(--tb-shape-lg);
      }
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
  private readonly boardClipboard = inject(BoardClipboard);
  private readonly snackbar = inject(Snackbar);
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
  protected readonly pageNumbers = computed(() =>
    Array.from({ length: Math.max(0, this.numPages()) }, (_, index) => index + 1),
  );
  protected readonly currentPage = signal(1);
  protected readonly pageInputValue = signal('1');
  protected readonly scale = signal(1);
  protected readonly zoomPercent = computed(() => Math.round(this.scale() * 100));
  protected readonly viewMode = signal<ViewerMode>('page');
  protected readonly interactionMode = signal<InteractionMode>('text');
  protected readonly interactionModes: { value: InteractionMode; label: string }[] = [
    { value: 'text', label: T.viewer.modeText },
    { value: 'snippet', label: T.viewer.modeSnippet },
  ];
  protected readonly railOpen = signal(true);
  protected readonly pagesToBoardOpen = signal(false);
  protected readonly snippetToBoardOpen = signal(false);
  protected readonly snippetMaterial = signal<SnippetMaterial | null>(null);
  protected readonly snippetBusy = signal(false);
  protected readonly activeCropPage = signal<number | null>(null);
  protected readonly boardTextbook = computed<BoardTextbook | null>(() => {
    const current = this.textbook();
    if (current === null) return null;
    return {
      ...current,
      pageCount: current.pageCount ?? (this.numPages() > 0 ? this.numPages() : null),
    };
  });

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

  private readonly defaultPageSize = signal<PageSize>({
    width: DEFAULT_PAGE_WIDTH,
    height: DEFAULT_PAGE_HEIGHT,
  });
  private readonly pageSizes = signal<ReadonlyMap<number, PageSize>>(new Map());
  private readonly renderedScales = signal<ReadonlyMap<number, number>>(new Map());

  private readonly stageRef = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly pageSlots = viewChildren<ElementRef<HTMLElement>>('pageSlot');
  private readonly searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly cropOverlays = viewChildren(PdfCropOverlay);

  private loadingTask: PdfLoadingTask | null = null;
  private readonly activeTasks = new Map<number, ActivePageTasks>();
  private readonly settlingRenders = new Map<number, Promise<unknown>>();
  private readonly pageRenderGen = new Map<number, number>();
  private readonly renderedPages = new Map<number, RenderedPageState>();
  private readonly visiblePages = new Set<number>();
  private readonly slotElements = new Map<number, HTMLElement>();
  private pageObserver: IntersectionObserver | null = null;
  private pendingScrollTarget: number | null = null;
  private pendingScrollBehavior: ScrollBehavior = 'instant';
  private programmaticScrollTarget: number | null = null;
  private programmaticScrollTimer: ReturnType<typeof setTimeout> | null = null;
  private pageTexts: Map<number, string> | null = null;
  private textExtractPromise: Promise<Map<number, string>> | null = null;
  private loadGeneration = 0;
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
      } else if (this.interactionMode() === 'snippet' && this.viewMode() === 'page') {
        event.preventDefault();
        if (this.cropOverlays().some((overlay) => overlay.hasSelection())) {
          this.clearAllCrops();
        } else {
          this.interactionMode.set('text');
        }
      } else if (this.viewMode() === 'grid') {
        event.preventDefault();
        this.exitGrid();
      }
      return;
    }
    if (this.pdfDoc() === null || this.viewMode() !== 'page' || isEditableTarget(event.target)) {
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        this.zoomIn();
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        this.zoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        this.resetZoom();
      }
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

  private readonly onStageWheel = (event: WheelEvent): void => {
    if (this.pdfDoc() === null) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (event.deltaY === 0) return;
      this.zoomBy(event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
      return;
    }
    this.clearProgrammaticScroll();
  };

  private readonly onStageScroll = (): void => {
    this.updateCurrentPageFromScroll();
  };

  private readonly onStageUserInteract = (): void => {
    this.clearProgrammaticScroll();
  };

  constructor() {
    this.document.addEventListener('keydown', this.onKeydown);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed.set(true);
      this.document.removeEventListener('keydown', this.onKeydown);
      this.clearProgrammaticScroll();
      this.teardownStage();
      void this.destroyDocument();
    });

    effect((onCleanup) => {
      const doc = this.pdfDoc();
      const engine = this.pdfEngine();
      const mode = this.viewMode();
      const stage = this.stageRef()?.nativeElement;
      const slots = this.pageSlots();
      if (doc === null || engine === null || mode !== 'page' || !stage || slots.length === 0) {
        return;
      }
      untracked(() => {
        this.setupStage(doc, engine, stage, slots);
      });
      onCleanup(() => {
        this.teardownStage(stage);
      });
    });

    effect(() => {
      const scale = this.scale();
      const doc = this.pdfDoc();
      const engine = this.pdfEngine();
      const mode = this.viewMode();
      if (doc === null || engine === null || mode !== 'page' || this.slotElements.size === 0) {
        return;
      }
      untracked(() => {
        this.onScaleChanged(doc, engine, scale);
      });
    });

    effect(() => {
      const page = this.currentPage();
      const doc = this.pdfDoc();
      const engine = this.pdfEngine();
      const mode = this.viewMode();
      if (doc === null || engine === null || mode !== 'page' || this.slotElements.size === 0) {
        return;
      }
      untracked(() => {
        this.ensurePageRendered(doc, engine, page, this.scale());
      });
    });

    effect(() => {
      const query = this.searchQuery();
      const matches = this.searchMatches();
      const activeIdx = this.activeMatchIndex();
      untracked(() => {
        this.applyHighlightsToAll(query, matches, activeIdx);
      });
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const generation = ++this.loadGeneration;
    this.teardownStage();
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

  protected slotWidth(pageNumber: number): number {
    const size = this.pageSizes().get(pageNumber) ?? this.defaultPageSize();
    return Math.max(1, Math.floor(size.width * this.scale()));
  }

  protected slotHeight(pageNumber: number): number {
    const size = this.pageSizes().get(pageNumber) ?? this.defaultPageSize();
    return Math.max(1, Math.floor(size.height * this.scale()));
  }

  protected pageRenderedScale(pageNumber: number): number {
    return this.renderedScales().get(pageNumber) ?? this.scale();
  }

  protected back(): void {
    if (this.returnable) {
      this.location.back();
    } else {
      void this.router.navigate(['/teacher/materials'], { queryParams: { tab: 'textbooks' } });
    }
  }

  protected goToPage(pageNumber: number, behavior: ScrollBehavior = 'smooth'): void {
    const total = this.numPages();
    if (total < 1) return;
    const clamped = clamp(Math.trunc(pageNumber), 1, total);
    if (clamped !== this.currentPage()) {
      this.clearAllCrops();
    }
    this.currentPage.set(clamped);
    this.pageInputValue.set(String(clamped));
    if (this.viewMode() === 'page') {
      this.scrollToPage(clamped, behavior);
    } else {
      this.pendingScrollTarget = clamped;
      this.pendingScrollBehavior = 'instant';
    }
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
    this.zoomBy(ZOOM_STEP);
  }

  protected zoomOut(): void {
    this.zoomBy(-ZOOM_STEP);
  }

  protected resetZoom(): void {
    this.setScaleAnchored(1);
  }

  protected fitWidth(): void {
    const stageWidth = this.stageRef()?.nativeElement.clientWidth ?? 0;
    const baseWidth =
      this.pageSizes().get(this.currentPage())?.width ?? this.defaultPageSize().width;
    if (stageWidth <= FIT_HORIZONTAL_PADDING || baseWidth <= 0) {
      this.setScaleAnchored(1);
      return;
    }
    const next = (stageWidth - FIT_HORIZONTAL_PADDING) / baseWidth;
    this.setScaleAnchored(next);
  }

  protected toggleRail(): void {
    this.railOpen.update((open) => !open);
  }

  protected toggleGrid(): void {
    if (this.viewMode() === 'grid') {
      this.exitGrid();
    } else {
      this.clearAllCrops();
      this.viewMode.set('grid');
    }
  }

  protected exitGrid(): void {
    this.pendingScrollTarget = this.currentPage();
    this.pendingScrollBehavior = 'instant';
    this.viewMode.set('page');
  }

  protected setInteractionMode(mode: InteractionMode): void {
    this.clearAllCrops();
    this.interactionMode.set(mode);
  }

  protected onCropStart(pageNumber: number): void {
    this.activeCropPage.set(pageNumber);
    const overlays = this.cropOverlays();
    const active = overlays[pageNumber - 1];
    for (const overlay of overlays) {
      if (overlay !== active) {
        overlay.clear();
      }
    }
  }

  protected onCropCancel(): void {
    this.clearAllCrops();
  }

  protected openPagesToBoard(): void {
    if (this.selection.count() === 0 || this.textbook() === null) return;
    this.pagesToBoardOpen.set(true);
  }

  protected createHomework(): void {
    const current = this.textbook();
    const pages = this.selection.ranges();
    if (current === null || pages.length === 0) return;
    void this.router.navigate(['/teacher/homework/new'], {
      queryParams: { textbook: current.id, pages },
    });
  }

  protected async sendSnippetToBoard(pageNumber: number, rect: NormalizedCropRect): Promise<void> {
    const doc = this.pdfDoc();
    const current = this.textbook();
    if (doc === null || current === null || this.snippetBusy()) return;
    this.snippetBusy.set(true);
    try {
      const page = await doc.getPage(pageNumber);
      const blob = await renderPdfCrop(page, rect);
      if (this.destroyed()) return;
      this.snippetMaterial.set({
        title: T.toBoard.title(current.title, String(pageNumber)),
        blob,
      });
      this.snippetToBoardOpen.set(true);
    } catch {
      if (!this.destroyed()) {
        this.snackbar.error(this.t.snippetFailed);
      }
    } finally {
      this.snippetBusy.set(false);
    }
  }

  protected async copySnippet(pageNumber: number, rect: NormalizedCropRect): Promise<void> {
    const doc = this.pdfDoc();
    if (doc === null || this.snippetBusy()) return;
    this.snippetBusy.set(true);
    let blob: Blob;
    try {
      const page = await doc.getPage(pageNumber);
      blob = await renderPdfCrop(page, rect);
    } catch {
      if (!this.destroyed()) {
        this.snackbar.error(this.t.snippetFailed);
      }
      this.snippetBusy.set(false);
      return;
    }
    try {
      await this.boardClipboard.copyBlob(blob);
      if (!this.destroyed()) {
        this.snackbar.success(this.t.snippetCopied);
        this.clearAllCrops();
      }
    } catch {
      if (!this.destroyed()) {
        this.snackbar.error(this.t.snippetCopyFailed);
      }
    } finally {
      this.snippetBusy.set(false);
    }
  }

  protected onSnippetPlaced(): void {
    this.clearAllCrops();
  }

  protected openPageFromGrid(page: number): void {
    this.goToPage(page, 'instant');
    this.pendingScrollTarget = this.currentPage();
    this.pendingScrollBehavior = 'instant';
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

  private zoomBy(delta: number): void {
    this.setScaleAnchored(this.scale() + delta);
  }

  private setScaleAnchored(target: number): void {
    const oldScale = this.scale();
    const nextScale = clamp(Math.round(target * 100) / 100, ZOOM_MIN, ZOOM_MAX);
    if (nextScale === oldScale) return;

    const stage = this.stageRef()?.nativeElement;
    const ratio = nextScale / oldScale;
    const prevScrollTop = stage?.scrollTop ?? 0;
    const prevScrollLeft = stage?.scrollLeft ?? 0;
    const halfHeight = (stage?.clientHeight ?? 0) / 2;
    const halfWidth = (stage?.clientWidth ?? 0) / 2;

    this.scale.set(nextScale);
    if (stage) {
      queueMicrotask(() => {
        if (this.destroyed()) return;
        stage.scrollTop = Math.max(0, (prevScrollTop + halfHeight) * ratio - halfHeight);
        stage.scrollLeft = Math.max(0, (prevScrollLeft + halfWidth) * ratio - halfWidth);
      });
    }
  }

  private clearAllCrops(): void {
    this.activeCropPage.set(null);
    for (const overlay of this.cropOverlays()) {
      overlay.clear();
    }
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

      if (doc.numPages > 0) {
        const firstPage = await doc.getPage(1);
        if (this.destroyed() || generation !== this.loadGeneration) {
          await doc.destroy();
          return;
        }
        const base = firstPage.getViewport({ scale: 1 });
        if (base.width > 0 && base.height > 0) {
          const size = { width: base.width, height: base.height };
          this.defaultPageSize.set(size);
          this.pageSizes.set(new Map([[1, size]]));
        }
      }

      const initial = parseInitialPage(this.page(), doc.numPages);
      this.pendingScrollTarget = initial > 1 ? initial : null;
      this.pendingScrollBehavior = 'instant';
      this.pdfDoc.set(doc);
      this.numPages.set(doc.numPages);
      this.currentPage.set(initial);
      this.pageInputValue.set(String(initial));
    } catch (error: unknown) {
      if (this.destroyed() || generation !== this.loadGeneration) return;
      if (this.pdfEngine()?.isCancelledError(error) === true) return;
      this.state.fail(error);
    }
  }

  private setupStage(
    doc: PdfDocument,
    engine: PdfEngine,
    stage: HTMLElement,
    slots: readonly ElementRef<HTMLElement>[],
  ): void {
    this.slotElements.clear();
    const byElement = new Map<Element, number>();
    for (const ref of slots) {
      const el = ref.nativeElement;
      const page = Number(el.dataset['page']);
      if (Number.isInteger(page) && page >= 1) {
        this.slotElements.set(page, el);
        byElement.set(el, page);
      }
    }

    stage.addEventListener('wheel', this.onStageWheel, { passive: false });
    stage.addEventListener('scroll', this.onStageScroll, { passive: true });
    stage.addEventListener('pointerdown', this.onStageUserInteract, { passive: true });
    stage.addEventListener('touchstart', this.onStageUserInteract, { passive: true });

    if (typeof IntersectionObserver === 'function') {
      this.pageObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const page = byElement.get(entry.target);
            if (page === undefined) continue;
            if (entry.isIntersecting) {
              this.visiblePages.add(page);
              this.ensurePageRendered(doc, engine, page, this.scale());
            } else {
              this.visiblePages.delete(page);
            }
          }
          this.evictFarPages();
        },
        { root: stage, rootMargin: RENDER_ROOT_MARGIN },
      );
      for (const el of this.slotElements.values()) {
        this.pageObserver.observe(el);
      }
    }

    if (this.pendingScrollTarget !== null) {
      const target = this.pendingScrollTarget;
      const behavior = this.pendingScrollBehavior;
      this.pendingScrollTarget = null;
      this.scrollToPage(target, behavior);
    }

    this.ensurePageRendered(doc, engine, this.currentPage(), this.scale());
  }

  private teardownStage(stage?: HTMLElement): void {
    const target = stage ?? this.stageRef()?.nativeElement;
    if (target) {
      target.removeEventListener('wheel', this.onStageWheel);
      target.removeEventListener('scroll', this.onStageScroll);
      target.removeEventListener('pointerdown', this.onStageUserInteract);
      target.removeEventListener('touchstart', this.onStageUserInteract);
    }
    this.pageObserver?.disconnect();
    this.pageObserver = null;
    this.cancelAllRenders();
    this.renderedPages.clear();
    this.visiblePages.clear();
    this.slotElements.clear();
    this.renderedScales.set(new Map());
  }

  private onScaleChanged(doc: PdfDocument, engine: PdfEngine, scale: number): void {
    this.cancelAllRenders();
    const toRender = new Set<number>(this.visiblePages);
    toRender.add(this.currentPage());

    for (const pageNumber of [...this.renderedPages.keys()]) {
      if (!toRender.has(pageNumber)) {
        this.clearRenderedSlot(pageNumber);
      }
    }
    for (const pageNumber of toRender) {
      this.ensurePageRendered(doc, engine, pageNumber, scale);
    }
  }

  private ensurePageRendered(
    doc: PdfDocument,
    engine: PdfEngine,
    pageNumber: number,
    scale: number,
  ): void {
    if (this.destroyed() || this.pdfDoc() !== doc || this.viewMode() !== 'page') return;
    const rendered = this.renderedPages.get(pageNumber);
    if (rendered?.scale === scale) return;
    const active = this.activeTasks.get(pageNumber);
    if (active?.scale === scale) return;
    void this.renderPage(doc, engine, pageNumber, scale);
  }

  private async renderPage(
    doc: PdfDocument,
    engine: PdfEngine,
    pageNumber: number,
    scale: number,
  ): Promise<void> {
    const slot = this.slotElements.get(pageNumber);
    if (!slot) return;
    const canvas = slot.querySelector<HTMLCanvasElement>('.tb-pdf-page__canvas');
    const textLayer = slot.querySelector<HTMLElement>('.tb-pdf-page__text-layer');
    if (!canvas || !textLayer) return;

    this.cancelPageRender(pageNumber);
    const gen = (this.pageRenderGen.get(pageNumber) ?? 0) + 1;
    this.pageRenderGen.set(pageNumber, gen);

    try {
      const pending = this.settlingRenders.get(pageNumber);
      if (pending !== undefined) {
        await pending;
      }
      if (
        this.destroyed() ||
        this.pdfDoc() !== doc ||
        this.scale() !== scale ||
        this.pageRenderGen.get(pageNumber) !== gen
      ) {
        return;
      }

      const page = await doc.getPage(pageNumber);
      if (
        this.destroyed() ||
        this.pdfDoc() !== doc ||
        this.scale() !== scale ||
        this.pageRenderGen.get(pageNumber) !== gen
      ) {
        return;
      }

      const baseViewport = page.getViewport({ scale: 1 });
      this.recordPageSize(pageNumber, baseViewport.width, baseViewport.height);

      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      canvas.style.width = `${String(Math.floor(viewport.width))}px`;
      canvas.style.height = `${String(Math.floor(viewport.height))}px`;
      this.setRenderedScale(pageNumber, viewport.scale);

      const renderTask = page.render({
        canvas,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });

      textLayer.replaceChildren();
      const textTask = page.renderTextLayer(textLayer, viewport);
      const done = Promise.allSettled([renderTask.promise, textTask.promise]).then(() => {
        if (this.settlingRenders.get(pageNumber) === done) {
          this.settlingRenders.delete(pageNumber);
        }
      });
      const tasks: ActivePageTasks = { scale, render: renderTask, text: textTask, done };
      this.activeTasks.set(pageNumber, tasks);
      this.settlingRenders.set(pageNumber, done);

      await Promise.all([renderTask.promise, textTask.promise]);
      if (this.activeTasks.get(pageNumber) !== tasks) return;
      this.activeTasks.delete(pageNumber);
      if (
        this.destroyed() ||
        this.pdfDoc() !== doc ||
        this.scale() !== scale ||
        this.pageRenderGen.get(pageNumber) !== gen
      ) {
        return;
      }

      const originals = textTask.textDivs.map(
        (div, index) => textTask.textItems[index] ?? div.textContent,
      );
      this.renderedPages.set(pageNumber, {
        scale,
        textDivs: textTask.textDivs,
        textOriginals: originals,
      });
      this.applyHighlightsForPage(
        pageNumber,
        this.searchQuery(),
        this.searchMatches(),
        this.activeMatchIndex(),
      );
      this.evictFarPages();
    } catch (error: unknown) {
      const active = this.activeTasks.get(pageNumber);
      if (active?.scale === scale) {
        this.activeTasks.delete(pageNumber);
      }
      if (
        this.destroyed() ||
        this.pdfDoc() !== doc ||
        this.scale() !== scale ||
        this.pageRenderGen.get(pageNumber) !== gen
      ) {
        return;
      }
      if (engine.isCancelledError(error)) return;
      this.state.fail(error);
    }
  }

  private recordPageSize(pageNumber: number, width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const existing = this.pageSizes().get(pageNumber);
    if (existing?.width === width && existing.height === height) return;
    const next = new Map(this.pageSizes());
    next.set(pageNumber, { width, height });
    this.pageSizes.set(next);
  }

  private setRenderedScale(pageNumber: number, value: number): void {
    if (this.renderedScales().get(pageNumber) === value) return;
    const next = new Map(this.renderedScales());
    next.set(pageNumber, value);
    this.renderedScales.set(next);
  }

  private evictFarPages(): void {
    if (this.renderedPages.size <= MAX_RENDERED_PAGES) return;
    const current = this.currentPage();
    for (const pageNumber of [...this.renderedPages.keys()]) {
      if (!this.visiblePages.has(pageNumber) && Math.abs(pageNumber - current) > EVICT_DISTANCE) {
        this.clearRenderedSlot(pageNumber);
      }
    }
  }

  private clearRenderedSlot(pageNumber: number): void {
    this.cancelPageRender(pageNumber);
    this.renderedPages.delete(pageNumber);
    const slot = this.slotElements.get(pageNumber);
    if (slot) {
      const canvas = slot.querySelector<HTMLCanvasElement>('.tb-pdf-page__canvas');
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      slot.querySelector<HTMLElement>('.tb-pdf-page__text-layer')?.replaceChildren();
    }
  }

  private scrollToPage(pageNumber: number, behavior: ScrollBehavior): void {
    const slot = this.slotElements.get(pageNumber);
    if (!slot || typeof slot.scrollIntoView !== 'function') return;
    if (behavior === 'smooth') {
      this.clearProgrammaticScroll();
      this.programmaticScrollTarget = pageNumber;
      this.programmaticScrollTimer = setTimeout(() => {
        this.programmaticScrollTarget = null;
        this.programmaticScrollTimer = null;
      }, PROGRAMMATIC_SCROLL_MS);
    } else {
      this.clearProgrammaticScroll();
    }
    slot.scrollIntoView({ behavior, block: 'start' });
  }

  private clearProgrammaticScroll(): void {
    this.programmaticScrollTarget = null;
    if (this.programmaticScrollTimer !== null) {
      clearTimeout(this.programmaticScrollTimer);
      this.programmaticScrollTimer = null;
    }
  }

  private updateCurrentPageFromScroll(): void {
    const stage = this.stageRef()?.nativeElement;
    if (!stage || this.slotElements.size === 0) return;
    const stageRect = stage.getBoundingClientRect();
    if (stageRect.height <= 0) return;

    const stageCenter = (stageRect.top + stageRect.bottom) / 2;
    let bestPage: number | null = null;
    let bestOverlap = -1;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const [pageNumber, slot] of this.slotElements) {
      const rect = slot.getBoundingClientRect();
      const overlap = Math.max(
        0,
        Math.min(rect.bottom, stageRect.bottom) - Math.max(rect.top, stageRect.top),
      );
      const center = (rect.top + rect.bottom) / 2;
      const distance = Math.abs(center - stageCenter);
      if (overlap > bestOverlap || (overlap === bestOverlap && distance < bestDistance)) {
        bestOverlap = overlap;
        bestDistance = distance;
        bestPage = pageNumber;
      }
    }

    if (bestPage === null) return;
    if (this.programmaticScrollTarget !== null) {
      if (bestPage === this.programmaticScrollTarget) {
        this.clearProgrammaticScroll();
      } else {
        return;
      }
    }
    if (bestPage !== this.currentPage()) {
      this.currentPage.set(bestPage);
      this.pageInputValue.set(String(bestPage));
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
        this.pendingScrollTarget = first.pageNumber;
        this.pendingScrollBehavior = 'instant';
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
      this.pendingScrollTarget = match.pageNumber;
      this.pendingScrollBehavior = 'instant';
      this.viewMode.set('page');
    }
    if (match.pageNumber !== this.currentPage()) {
      this.goToPage(match.pageNumber);
    }
  }

  private applyHighlightsToAll(
    query: string,
    matches: readonly PdfSearchMatch[],
    activeIndex: number,
  ): void {
    for (const pageNumber of this.renderedPages.keys()) {
      this.applyHighlightsForPage(pageNumber, query, matches, activeIndex);
    }
  }

  private applyHighlightsForPage(
    pageNumber: number,
    query: string,
    matches: readonly PdfSearchMatch[],
    activeIndex: number,
  ): void {
    const rendered = this.renderedPages.get(pageNumber);
    if (!rendered || rendered.textDivs.length === 0) return;
    const active = matches[activeIndex];
    const activeOnPage = active?.pageNumber === pageNumber ? active.matchIndexOnPage : null;
    highlightTextLayer(rendered.textDivs, rendered.textOriginals, query, activeOnPage);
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

  private cancelPageRender(pageNumber: number): void {
    this.pageRenderGen.set(pageNumber, (this.pageRenderGen.get(pageNumber) ?? 0) + 1);
    const tasks = this.activeTasks.get(pageNumber);
    if (!tasks) return;
    this.activeTasks.delete(pageNumber);
    tasks.render.cancel();
    tasks.text.cancel();
  }

  private cancelAllRenders(): void {
    for (const pageNumber of [...this.activeTasks.keys()]) {
      this.cancelPageRender(pageNumber);
    }
  }

  private async destroyDocument(): Promise<void> {
    this.pageTexts = null;
    this.textExtractPromise = null;
    this.pageSizes.set(new Map());
    this.defaultPageSize.set({ width: DEFAULT_PAGE_WIDTH, height: DEFAULT_PAGE_HEIGHT });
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
