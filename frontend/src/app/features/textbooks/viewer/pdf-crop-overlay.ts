import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ButtonDirective, ButtonIcon, ButtonLabel } from 'primeng/button';
import { T } from '../i18n/texts';
import type { NormalizedCropRect } from './pdf-crop';

/** Minimum selection size in CSS pixels on each axis to guard against accidental clicks. */
export const MIN_CROP_PX = 16;

/** Fallback toolbar size in CSS px before DOM measurement (or in jsdom without layout). */
const FALLBACK_ACTIONS_WIDTH_PX = 340;
const FALLBACK_ACTIONS_HEIGHT_PX = 48;
/** Gap between the selection box edge and the floating toolbar (matches --tb-space-2). */
const ACTIONS_GAP_PX = 8;
/** Minimum inset from the page edges when clamping the toolbar inside the host. */
const EDGE_INSET_PX = 8;

type ActionsPlacement = 'below' | 'above' | 'inside';

interface SizePx {
  readonly width: number;
  readonly height: number;
}

interface ActionsLayout {
  readonly placement: ActionsPlacement;
  readonly leftPercent: number;
  readonly topPercent: number;
}

interface DragOrigin {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly hostLeft: number;
  readonly hostTop: number;
  readonly hostWidth: number;
  readonly hostHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Rectangular area-selection overlay rendered over `.tb-pdf-page__sheet` in «Фрагмент» mode
 * (497.3): supports pointer drag to draw a crop region with an outer dim mask, minimum-size guard,
 * and an anchored floating action strip («На доску», «Копировать», «Отмена»).
 */
@Component({
  selector: 'tb-pdf-crop-overlay',
  imports: [ButtonDirective, ButtonIcon, ButtonLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'tb-pdf-crop',
    role: 'region',
    '[attr.aria-label]': 't.cropArea',
    '(pointerdown)': 'onPointerDown($event)',
    '(pointermove)': 'onPointerMove($event)',
    '(pointerup)': 'onPointerUp($event)',
    '(pointercancel)': 'onPointerCancel($event)',
  },
  template: `
    @if (activeRect(); as rect) {
      <div class="tb-pdf-crop__mask">
        <div
          class="tb-pdf-crop__box"
          [style.left.%]="rect.x * 100"
          [style.top.%]="rect.y * 100"
          [style.width.%]="rect.width * 100"
          [style.height.%]="rect.height * 100"
        ></div>
      </div>
    } @else if (showHint()) {
      <div class="tb-pdf-crop__hint" aria-live="polite">{{ t.cropHint }}</div>
    }

    @if (!dragging() && selectionRect(); as rect) {
      @let layout = actionsLayout();
      <div
        #actionsBar
        class="tb-pdf-crop__actions"
        role="toolbar"
        [attr.aria-label]="t.cropActions"
        [class.tb-pdf-crop__actions--above]="layout.placement === 'above'"
        [class.tb-pdf-crop__actions--inside]="layout.placement === 'inside'"
        [style.left.%]="layout.leftPercent"
        [style.top.%]="layout.topPercent"
      >
        <button pButton type="button" [rounded]="true" [loading]="busy()" (click)="onToBoard(rect)">
          <i pButtonIcon class="tb-i tb-i-co_present" aria-hidden="true"></i>
          <span pButtonLabel>{{ t.toBoard }}</span>
        </button>
        <button
          pButton
          type="button"
          [text]="true"
          [rounded]="true"
          severity="secondary"
          [disabled]="busy()"
          (click)="onCopy(rect)"
        >
          <i pButtonIcon class="tb-i tb-i-content_copy" aria-hidden="true"></i>
          <span pButtonLabel>{{ t.copySnippet }}</span>
        </button>
        <button
          pButton
          type="button"
          [text]="true"
          [rounded]="true"
          severity="secondary"
          [disabled]="busy()"
          (click)="onCancelSelection()"
        >
          <i pButtonIcon class="tb-i tb-i-close" aria-hidden="true"></i>
          <span pButtonLabel>{{ t.cancelSnippet }}</span>
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      z-index: 3;
      cursor: crosshair;
      touch-action: none;
      user-select: none;
    }

    .tb-pdf-crop__mask {
      position: absolute;
      inset: 0;
      overflow: hidden;
      pointer-events: none;
    }

    .tb-pdf-crop__hint {
      position: absolute;
      top: var(--tb-space-3);
      left: 50%;
      transform: translateX(-50%);
      padding: var(--tb-space-1-5) var(--tb-space-3);
      border-radius: var(--tb-shape-full);
      background: color-mix(in srgb, var(--p-md-inverse-surface) 88%, transparent);
      color: var(--p-md-inverse-on-surface);
      font: var(--tb-type-label-m);
      letter-spacing: var(--tb-tracking-label-m);
      white-space: nowrap;
      pointer-events: none;
    }

    .tb-pdf-crop__box {
      position: absolute;
      box-sizing: border-box;
      border: 2px solid var(--p-md-primary);
      border-radius: var(--tb-shape-xs);
      box-shadow: 0 0 0 9999px rgb(0 0 0 / 42%);
      pointer-events: none;
    }

    .tb-pdf-crop__actions {
      position: absolute;
      z-index: 4;
      display: inline-flex;
      align-items: center;
      gap: var(--tb-space-1);
      padding: var(--tb-space-1) var(--tb-space-2);
      margin-top: var(--tb-space-2);
      border: 1px solid var(--p-md-outline-variant);
      border-radius: var(--tb-shape-full);
      background: var(--p-md-surface-container-high);
      box-shadow: var(--tb-elevation-3);
      transform: translateX(-50%);
      cursor: default;
      white-space: nowrap;
    }

    .tb-pdf-crop__actions--above {
      margin-top: 0;
      transform: translate(-50%, calc(-100% - var(--tb-space-2)));
    }

    .tb-pdf-crop__actions--inside {
      margin-top: 0;
      transform: translate(-50%, -100%);
    }
  `,
})
export class PdfCropOverlay {
  protected readonly t = T.viewer;
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly actionsBarRef = viewChild<ElementRef<HTMLElement>>('actionsBar');

  /** Disables action buttons and shows loading on «На доску» while the PNG is being rendered. */
  readonly busy = input(false);
  /** Whether to show the floating hint pill when no area is selected yet. */
  readonly showHint = input(true);

  readonly selectionStart = output();
  readonly toBoard = output<NormalizedCropRect>();
  readonly copySnippet = output<NormalizedCropRect>();
  readonly cancelled = output();

  protected readonly dragging = signal(false);
  protected readonly draftRect = signal<NormalizedCropRect | null>(null);
  protected readonly selectionRect = signal<NormalizedCropRect | null>(null);
  protected readonly activeRect = computed(() => this.draftRect() ?? this.selectionRect());
  readonly hasSelection = computed(() => this.selectionRect() !== null);

  private readonly hostSize = signal<SizePx | null>(null);
  private readonly actionsSize = signal<SizePx | null>(null);

  protected readonly actionsLayout = computed<ActionsLayout>(() => {
    const rect = this.selectionRect();
    const host = this.hostSize();
    if (rect === null || host === null) {
      return { placement: 'below', leftPercent: 50, topPercent: 0 };
    }

    const bar = this.actionsSize();
    const barWidth = bar?.width ?? FALLBACK_ACTIONS_WIDTH_PX;
    const barHeight = bar?.height ?? FALLBACK_ACTIONS_HEIGHT_PX;

    const selCenterX = (rect.x + rect.width / 2) * host.width;
    const minCenterX = barWidth / 2 + EDGE_INSET_PX;
    const maxCenterX = host.width - barWidth / 2 - EDGE_INSET_PX;
    const centerX =
      minCenterX <= maxCenterX ? clamp(selCenterX, minCenterX, maxCenterX) : host.width / 2;

    const selTop = rect.y * host.height;
    const selBottom = (rect.y + rect.height) * host.height;
    const fitsBelow = selBottom + ACTIONS_GAP_PX + barHeight + EDGE_INSET_PX <= host.height;
    const fitsAbove = selTop - ACTIONS_GAP_PX - barHeight >= EDGE_INSET_PX;

    let placement: ActionsPlacement;
    let topPx: number;
    if (fitsBelow) {
      placement = 'below';
      topPx = selBottom;
    } else if (fitsAbove) {
      placement = 'above';
      topPx = selTop;
    } else {
      placement = 'inside';
      const minAnchorY = barHeight + EDGE_INSET_PX;
      const maxAnchorY = host.height - EDGE_INSET_PX;
      topPx =
        minAnchorY <= maxAnchorY
          ? clamp(selBottom - EDGE_INSET_PX, minAnchorY, maxAnchorY)
          : Math.max(host.height - EDGE_INSET_PX, 0);
    }

    return {
      placement,
      leftPercent: (centerX / host.width) * 100,
      topPercent: (topPx / host.height) * 100,
    };
  });

  private drag: DragOrigin | null = null;

  constructor() {
    afterRenderEffect(() => {
      this.selectionRect();
      this.busy();
      const barEl = this.actionsBarRef()?.nativeElement;
      if (barEl === undefined) return;
      const barRect = barEl.getBoundingClientRect();
      const barWidth = barRect.width > 0 ? barRect.width : barEl.offsetWidth;
      const barHeight = barRect.height > 0 ? barRect.height : barEl.offsetHeight;
      if (barWidth > 0 && barHeight > 0) {
        this.updateSize(this.actionsSize, barWidth, barHeight);
      }
      const hostRect = this.hostRef.nativeElement.getBoundingClientRect();
      if (hostRect.width > 0 && hostRect.height > 0) {
        this.updateSize(this.hostSize, hostRect.width, hostRect.height);
      }
    });

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry === undefined) return;
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          this.updateSize(this.hostSize, width, height);
        }
      });
      observer.observe(this.hostRef.nativeElement);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
      });
    }
  }

  clear(): void {
    this.drag = null;
    this.dragging.set(false);
    this.draftRect.set(null);
    this.selectionRect.set(null);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.busy()) return;
    if (event.target instanceof Element && event.target.closest('.tb-pdf-crop__actions') !== null) {
      return;
    }
    const host = this.hostRef.nativeElement;
    const bounds = host.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    event.preventDefault();
    const startX = clamp(event.clientX - bounds.left, 0, bounds.width);
    const startY = clamp(event.clientY - bounds.top, 0, bounds.height);
    this.drag = {
      pointerId: event.pointerId,
      startX,
      startY,
      hostLeft: bounds.left,
      hostTop: bounds.top,
      hostWidth: bounds.width,
      hostHeight: bounds.height,
    };
    this.dragging.set(true);
    this.selectionRect.set(null);
    this.selectionStart.emit();
    this.draftRect.set({
      x: startX / bounds.width,
      y: startY / bounds.height,
      width: 0,
      height: 0,
    });
    if (typeof host.setPointerCapture === 'function') {
      try {
        host.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic events in tests may not have an active pointer id.
      }
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.draftRect.set(this.computeRect(this.drag, event.clientX, event.clientY).normalized);
  }

  protected onPointerUp(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId) return;
    const { hostWidth, hostHeight } = this.drag;
    const { normalized, pixelWidth, pixelHeight } = this.computeRect(
      this.drag,
      event.clientX,
      event.clientY,
    );
    this.finishDrag(this.drag.pointerId);
    if (pixelWidth >= MIN_CROP_PX && pixelHeight >= MIN_CROP_PX) {
      this.updateSize(this.hostSize, hostWidth, hostHeight);
      this.selectionRect.set(normalized);
    } else {
      this.selectionRect.set(null);
    }
  }

  protected onPointerCancel(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.finishDrag(this.drag.pointerId);
    this.selectionRect.set(null);
  }

  protected onToBoard(rect: NormalizedCropRect): void {
    this.toBoard.emit(rect);
  }

  protected onCopy(rect: NormalizedCropRect): void {
    this.copySnippet.emit(rect);
  }

  protected onCancelSelection(): void {
    this.clear();
    this.cancelled.emit();
  }

  private updateSize(target: WritableSignal<SizePx | null>, width: number, height: number): void {
    const prev = target();
    if (
      prev !== null &&
      Math.abs(prev.width - width) <= 0.5 &&
      Math.abs(prev.height - height) <= 0.5
    ) {
      return;
    }
    target.set({ width, height });
  }

  private finishDrag(pointerId: number): void {
    const host = this.hostRef.nativeElement;
    if (typeof host.releasePointerCapture === 'function') {
      try {
        host.releasePointerCapture(pointerId);
      } catch {
        // Ignore if capture was already released or not acquired.
      }
    }
    this.drag = null;
    this.dragging.set(false);
    this.draftRect.set(null);
  }

  private computeRect(
    drag: DragOrigin,
    clientX: number,
    clientY: number,
  ): {
    readonly normalized: NormalizedCropRect;
    readonly pixelWidth: number;
    readonly pixelHeight: number;
  } {
    const currentX = clamp(clientX - drag.hostLeft, 0, drag.hostWidth);
    const currentY = clamp(clientY - drag.hostTop, 0, drag.hostHeight);
    const left = Math.min(drag.startX, currentX);
    const top = Math.min(drag.startY, currentY);
    const pixelWidth = Math.abs(currentX - drag.startX);
    const pixelHeight = Math.abs(currentY - drag.startY);
    return {
      pixelWidth,
      pixelHeight,
      normalized: {
        x: left / drag.hostWidth,
        y: top / drag.hostHeight,
        width: pixelWidth / drag.hostWidth,
        height: pixelHeight / drag.hostHeight,
      },
    };
  }
}
