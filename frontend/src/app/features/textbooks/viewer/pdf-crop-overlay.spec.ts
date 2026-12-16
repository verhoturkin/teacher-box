import { ComponentFixture, TestBed } from '@angular/core/testing';
import { testProviders } from '@testing/setup';
import type { NormalizedCropRect } from './pdf-crop';
import { PdfCropOverlay } from './pdf-crop-overlay';

function pointerEvent(type: string, init: Partial<PointerEventInit> = {}): Event {
  if (typeof PointerEvent === 'function') {
    return new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, ...init });
  }
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  return event;
}

describe('PdfCropOverlay', () => {
  let fixture: ComponentFixture<PdfCropOverlay>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PdfCropOverlay],
      providers: [...testProviders()],
    });
    fixture = TestBed.createComponent(PdfCropOverlay);
    fixture.detectChanges();
  });

  function host(): HTMLElement {
    const el: unknown = fixture.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement');
    }
    return el;
  }

  function mockBounds(width = 400, height = 800, left = 100, top = 50): void {
    vi.spyOn(host(), 'getBoundingClientRect').mockReturnValue(
      new DOMRect(left, top, width, height),
    );
  }

  function drag(x1: number, y1: number, x2: number, y2: number): void {
    const el = host();
    el.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: x1, clientY: y1 }));
    fixture.detectChanges();
    el.dispatchEvent(pointerEvent('pointermove', { button: 0, clientX: x2, clientY: y2 }));
    fixture.detectChanges();
    el.dispatchEvent(pointerEvent('pointerup', { button: 0, clientX: x2, clientY: y2 }));
    fixture.detectChanges();
  }

  it('shows a hint initially and ignores tiny drags below the minimum size', () => {
    mockBounds();
    expect(host().querySelector('.tb-pdf-crop__hint')?.textContent).toContain('Выделите область');
    expect(fixture.componentInstance.hasSelection()).toBe(false);

    // 10x10 px drag is below MIN_CROP_PX (16).
    drag(150, 100, 160, 110);
    expect(fixture.componentInstance.hasSelection()).toBe(false);
    expect(host().querySelector('[role="toolbar"]')).toBeNull();
  });

  it('ignores secondary mouse button and zero-size bounds', () => {
    mockBounds(0, 0);
    drag(100, 50, 200, 200);
    expect(fixture.componentInstance.hasSelection()).toBe(false);

    mockBounds();
    host().dispatchEvent(pointerEvent('pointerdown', { button: 2, clientX: 150, clientY: 100 }));
    host().dispatchEvent(pointerEvent('pointerup', { button: 2, clientX: 250, clientY: 200 }));
    fixture.detectChanges();
    expect(fixture.componentInstance.hasSelection()).toBe(false);
  });

  it('draws a normalized rectangle in any drag direction and emits toBoard, copy and cancel', () => {
    mockBounds(400, 800, 100, 50);
    const toBoard: NormalizedCropRect[] = [];
    const copied: NormalizedCropRect[] = [];
    let cancelled = 0;
    fixture.componentInstance.toBoard.subscribe((rect) => toBoard.push(rect));
    fixture.componentInstance.copySnippet.subscribe((rect) => copied.push(rect));
    fixture.componentInstance.cancelled.subscribe(() => {
      cancelled++;
    });

    // Reverse drag: from (300, 450) to (200, 250) inside (100, 50, 400, 800).
    drag(300, 450, 200, 250);

    expect(fixture.componentInstance.hasSelection()).toBe(true);
    const box = host().querySelector<HTMLElement>('.tb-pdf-crop__box');
    expect(box).not.toBeNull();
    expect(box?.style.left).toBe('25%');
    expect(box?.style.top).toBe('25%');
    expect(box?.style.width).toBe('25%');
    expect(box?.style.height).toBe('25%');

    const buttons = [...host().querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
    expect(buttons.map((b) => b.textContent.trim())).toEqual(['На доску', 'Копировать', 'Отмена']);

    buttons[0]!.click();
    expect(toBoard).toEqual([{ x: 0.25, y: 0.25, width: 0.25, height: 0.25 }]);

    buttons[1]!.click();
    expect(copied).toEqual([{ x: 0.25, y: 0.25, width: 0.25, height: 0.25 }]);

    buttons[2]!.click();
    fixture.detectChanges();
    expect(cancelled).toBe(1);
    expect(fixture.componentInstance.hasSelection()).toBe(false);
  });

  it('wraps the dim crop box in a clipping mask while keeping the action bar outside the mask', () => {
    mockBounds(600, 800, 0, 0);
    drag(100, 100, 300, 300);

    const mask = host().querySelector<HTMLElement>('.tb-pdf-crop__mask');
    const box = host().querySelector<HTMLElement>('.tb-pdf-crop__box');
    const actions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions');

    expect(mask).not.toBeNull();
    expect(box).not.toBeNull();
    expect(actions).not.toBeNull();
    expect(mask?.contains(box)).toBe(true);
    expect(mask?.contains(actions)).toBe(false);
    expect(getComputedStyle(host()).overflow).not.toBe('hidden');
    expect(getComputedStyle(mask!).overflow).toBe('hidden');
  });

  it('places the action bar above the crop box when selecting near the bottom edge', () => {
    mockBounds(400, 800, 0, 0);
    drag(40, 600, 360, 780);

    const actions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions');
    expect(actions?.classList.contains('tb-pdf-crop__actions--above')).toBe(true);
    expect(actions?.classList.contains('tb-pdf-crop__actions--inside')).toBe(false);
  });

  it('clamps bottom-right and left-edge selections horizontally inside the page bounds', () => {
    // 600px wide page, fallback bar width 340px + 8px edge inset -> center in [178, 422] px.
    mockBounds(600, 800, 0, 0);
    drag(460, 620, 595, 790);

    const rightActions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions');
    expect(rightActions?.classList.contains('tb-pdf-crop__actions--above')).toBe(true);
    const rightCenterPx = (Number.parseFloat(rightActions!.style.left) / 100) * 600;
    expect(rightCenterPx + 340 / 2).toBeLessThanOrEqual(600 - 8 + 0.01);

    // Left-edge selection: toolbar left edge must stay >= 8px.
    drag(5, 200, 90, 340);
    const leftActions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions');
    expect(leftActions?.classList.contains('tb-pdf-crop__actions--above')).toBe(false);
    const leftCenterPx = (Number.parseFloat(leftActions!.style.left) / 100) * 600;
    expect(leftCenterPx - 340 / 2).toBeGreaterThanOrEqual(8 - 0.01);
  });

  it('centers the action bar on narrow pages instead of clipping or pushing it off-side', () => {
    mockBounds(260, 600, 0, 0);
    drag(180, 100, 255, 200);

    const actions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions');
    expect(actions?.style.left).toBe('50%');
  });

  it('anchors the action bar inside the selection for tall full-height selections', () => {
    mockBounds(500, 800, 0, 0);
    // Starts near top (y = 20 / 800 = 0.025 <= 0.14) and reaches near bottom (780 / 800 = 0.975 > 0.82).
    drag(60, 20, 440, 780);

    const actions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions');
    expect(actions?.classList.contains('tb-pdf-crop__actions--inside')).toBe(true);
    expect(actions?.classList.contains('tb-pdf-crop__actions--above')).toBe(false);
    const anchorTopPx = (Number.parseFloat(actions!.style.top) / 100) * 800;
    // Anchored inside near the selection bottom (780 - 8 = 772), well inside [0, 800].
    expect(anchorTopPx).toBeLessThanOrEqual(800 - 8 + 0.01);
    expect(anchorTopPx).toBeGreaterThan(48);
  });

  it('uses measured toolbar bounds when layout dimensions are available', () => {
    mockBounds(600, 800, 0, 0);
    drag(500, 200, 590, 350);

    const actions = host().querySelector<HTMLElement>('.tb-pdf-crop__actions')!;
    vi.spyOn(actions, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 40));

    // Trigger re-measurement via busy toggle and verify clamp uses measured 200px width:
    // max center = 600 - 200/2 - 8 = 492px -> 82%.
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    fixture.detectChanges();

    const centerPx = (Number.parseFloat(actions.style.left) / 100) * 600;
    expect(centerPx).toBeCloseTo(492, 1);
  });

  it('aborts dragging on pointercancel and respects busy state', () => {
    mockBounds(400, 800, 0, 0);
    const el = host();
    el.dispatchEvent(pointerEvent('pointerdown', { button: 0, clientX: 50, clientY: 50 }));
    el.dispatchEvent(pointerEvent('pointermove', { button: 0, clientX: 250, clientY: 250 }));
    el.dispatchEvent(pointerEvent('pointercancel', { button: 0, clientX: 250, clientY: 250 }));
    fixture.detectChanges();
    expect(fixture.componentInstance.hasSelection()).toBe(false);

    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    drag(50, 50, 250, 250);
    expect(fixture.componentInstance.hasSelection()).toBe(false);
  });
});
