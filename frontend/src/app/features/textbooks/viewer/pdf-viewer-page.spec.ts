import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { Snackbar } from '@core/snackbar/snackbar';
import { BoardClipboard } from '@features/boards/parts';
import { FileSaver } from '@shared/files/file-saver';
import { authResponse } from '@testing/auth';
import { aBoard } from '@testing/boards-fixtures';
import { FakePdf, FakePdfPageSpec, fakePdf } from '@testing/pdf-fake';
import { testProviders } from '@testing/setup';
import { aTextbook, aWorkbook } from '@testing/textbooks-fixtures';
import { PDF_IMPORTS } from './pdf-loader';
import { PdfViewerPage } from './pdf-viewer-page';

describe('PdfViewerPage', () => {
  let fixture: ComponentFixture<PdfViewerPage>;
  let backend: HttpTestingController;
  let fake: FakePdf;
  let fileSaver: { save: ReturnType<typeof vi.fn> };

  function create(
    pages: readonly FakePdfPageSpec[] | number = [
      { text: 'Unit 1\nPresent Simple and simple rules' },
      { text: 'Unit 2\nPast Tense' },
      { text: 'Unit 3\nSimple exercises' },
      { text: 'Unit 4\nSummary' },
    ],
    options: {
      id?: string;
      page?: string;
      failPdf?: boolean;
      overrideEngine?: FakePdf['engine'];
    } = {},
  ): void {
    fake = fakePdf(pages);
    fileSaver = { save: vi.fn() };
    TestBed.configureTestingModule({
      imports: [PdfViewerPage],
      providers: [
        ...testProviders(),
        { provide: FileSaver, useValue: fileSaver },
        {
          provide: PDF_IMPORTS,
          useValue: () =>
            options.failPdf
              ? Promise.reject(new Error('worker failed'))
              : Promise.resolve(options.overrideEngine ?? fake.engine),
        },
      ],
    });
    TestBed.inject(AuthService).acceptSession(authResponse('TEACHER', 900, 'jwt-teacher'));
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PdfViewerPage);
    fixture.componentRef.setInput('id', options.id ?? 'tb-1');
    if (options.page !== undefined) {
      fixture.componentRef.setInput('page', options.page);
    }
  }

  async function flushTextbook(list = [aTextbook({ id: 'tb-1', title: 'Spotlight 5' })]) {
    fixture.detectChanges();
    backend.expectOne('/api/teacher/textbooks').flush(list);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.renders.length).toBeGreaterThan(0);
      expect(fake.textLayers.length).toBeGreaterThan(0);
    });
  }

  function host(): HTMLElement {
    const el: unknown = fixture.nativeElement;
    if (!(el instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement');
    }
    return el;
  }

  function button(ariaLabel: string): HTMLButtonElement {
    const el = host().querySelector<HTMLButtonElement>(`button[aria-label="${ariaLabel}"]`);
    if (!el) throw new Error(`Button not found: ${ariaLabel}`);
    return el;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    backend.verify();
  });

  it('loads the PDF with Bearer header, renders canvas + text layer, and destroys on teardown', async () => {
    create();
    await flushTextbook();

    expect(host().querySelector('h1')?.textContent).toContain('Spotlight 5');
    expect(fake.sources).toEqual([
      {
        url: '/api/teacher/textbooks/tb-1/file',
        httpHeaders: { Authorization: 'Bearer jwt-teacher' },
      },
    ]);
    expect(fake.textLayers[0]?.pageNumber).toBe(1);
    expect(host().querySelector('.tb-pdf-page__text-layer')?.textContent).toContain(
      'Present Simple',
    );
    expect(host().querySelector('.tb-pdf-page__page-total')?.textContent).toContain('из 4');

    // Fallback back link points to Materials textbooks tab when opened directly.
    const backLink = host().querySelector<HTMLAnchorElement>('header a');
    expect(backLink?.getAttribute('href')).toContain('/teacher/materials');

    fixture.destroy();
    await vi.waitFor(() => {
      expect(fake.destroyedDocuments).toBe(1);
    });
  });

  it('honors the initial ?page=N query parameter and clamps out-of-range values', async () => {
    create(undefined, { page: '3' });
    await flushTextbook();

    expect(fake.textLayers.at(-1)?.pageNumber).toBe(3);
    const pageInput = host().querySelector<HTMLInputElement>('input[aria-label="Номер страницы"]');
    expect(pageInput?.value).toBe('3');
  });

  it('clamps ?page=999 to the last page', async () => {
    create(undefined, { page: '999' });
    await flushTextbook();

    expect(fake.textLayers.at(-1)?.pageNumber).toBe(4);
  });

  it('navigates pages via buttons, page input and keyboard arrows', async () => {
    create();
    await flushTextbook();

    const pageInput = host().querySelector<HTMLInputElement>('input[aria-label="Номер страницы"]')!;

    button('Следующая страница').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(2);
      expect(pageInput.value).toBe('2');
    });

    button('Предыдущая страница').click();
    fixture.detectChanges();
    expect(pageInput.value).toBe('1');

    // Page input jump.
    pageInput.value = '4';
    pageInput.dispatchEvent(new Event('input'));
    pageInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(4);
      expect(pageInput.value).toBe('4');
    });

    // Invalid input resets to current page.
    pageInput.value = '99';
    pageInput.dispatchEvent(new Event('input'));
    pageInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(pageInput.value).toBe('4');

    // Keyboard ArrowLeft / ArrowRight when not in an input.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(3);
      expect(pageInput.value).toBe('3');
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(pageInput.value).toBe('4');
  });

  it('zooms in, zooms out and fits to stage width', async () => {
    create();
    await flushTextbook();

    expect(host().querySelector('.tb-pdf-page__zoom-label')?.textContent).toContain('100%');

    button('Увеличить').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.viewport.scale).toBe(1.25);
    });
    expect(host().querySelector('.tb-pdf-page__zoom-label')?.textContent).toContain('125%');

    button('Уменьшить').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.viewport.scale).toBe(1);
    });

    // Fit width uses stage clientWidth when available.
    const stage = host().querySelector<HTMLElement>('.tb-pdf-page__stage')!;
    Object.defineProperty(stage, 'clientWidth', { configurable: true, value: 940 });
    button('По ширине').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.viewport.scale).toBe(1.5);
    });
  });

  it('searches across all pages with Ctrl+F, navigates matches, highlights and closes on Esc', async () => {
    create();
    await flushTextbook();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
    fixture.detectChanges();

    const searchInput = host().querySelector<HTMLInputElement>(
      'input[aria-label="Поиск по тексту учебника"]',
    );
    expect(searchInput).not.toBeNull();

    searchInput!.value = 'simple';
    searchInput!.dispatchEvent(new Event('input'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('.tb-pdf-page__search-status')?.textContent).toBe('1 из 3');
    });

    // Highlights rendered in TextLayer on page 1 (2 matches, first is active).
    const page1Marks = host().querySelectorAll('.tb-pdf-page__text-layer mark.tb-pdf-match');
    expect(page1Marks).toHaveLength(2);
    expect(page1Marks[0]?.classList.contains('tb-pdf-match--active')).toBe(true);

    // Next match stays on page 1 and activates the second mark.
    button('Следующее совпадение (Enter)').click();
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__search-status')?.textContent).toBe('2 из 3');
    expect(
      host()
        .querySelectorAll('.tb-pdf-page__text-layer mark.tb-pdf-match')[1]
        ?.classList.contains('tb-pdf-match--active'),
    ).toBe(true);

    // Enter moves to match 3 on page 3.
    searchInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(3);
      expect(host().querySelector('.tb-pdf-page__search-status')?.textContent).toBe('3 из 3');
    });
    expect(
      host().querySelectorAll('.tb-pdf-page__text-layer mark.tb-pdf-match--active'),
    ).toHaveLength(1);

    // Shift+Enter goes back to match 2 on page 1 (page 1 is already rendered in continuous scroll).
    searchInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host().querySelector<HTMLInputElement>('input[aria-label="Номер страницы"]')?.value,
      ).toBe('1');
      expect(host().querySelector('.tb-pdf-page__search-status')?.textContent).toBe('2 из 3');
    });

    // Unmatched query shows «Ничего не найдено».
    searchInput!.value = 'zzzzzz';
    searchInput!.dispatchEvent(new Event('input'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('.tb-pdf-page__search-status')?.textContent).toBe(
        'Ничего не найдено',
      );
    });

    // Esc closes search bar and clears highlights.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(host().querySelector('input[aria-label="Поиск по тексту учебника"]')).toBeNull();
    expect(host().querySelectorAll('.tb-pdf-page__text-layer mark')).toHaveLength(0);
  });

  it('toggles thumbnail rail and page-grid mode, and selects pages with Shift-click', async () => {
    create();
    await flushTextbook();

    // Rail is open by default with 4 page thumbnails.
    expect(host().querySelectorAll('.tb-pdf-page__rail .tb-pdf-thumb')).toHaveLength(4);

    // Click thumbnail 2 in rail jumps to page 2.
    button('Открыть страницу 2').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(2);
    });

    // Checkbox click on page 1 + Shift-click on page 3 selects 1-3.
    const check1 = host().querySelector<HTMLInputElement>(
      'input[aria-label="Выбрать страницу 1"]',
    )!;
    const check3 = host().querySelector<HTMLInputElement>(
      'input[aria-label="Выбрать страницу 3"]',
    )!;
    check1.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    check3.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.selection.pages()).toEqual([1, 2, 3]);
    expect(fixture.componentInstance.selection.ranges()).toBe('1-3');

    // Toggle rail off and back on.
    button('Показать или скрыть миниатюры').click();
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__rail')).toBeNull();

    // Switch to page-grid mode: header button is highlighted and grid toolbar has «Вернуться к просмотру».
    const gridBtn = button('Сетка страниц');
    gridBtn.click();
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__grid')).not.toBeNull();
    expect(host().querySelectorAll('.tb-pdf-page__grid .tb-pdf-thumb')).toHaveLength(4);
    const activeGridBtn = button('Режим просмотра страницы');
    expect(activeGridBtn.getAttribute('aria-pressed')).toBe('true');
    expect(activeGridBtn.classList.contains('tb-pdf-page__toggle--active')).toBe(true);
    const backToReadingBtn = [
      ...host().querySelectorAll<HTMLButtonElement>('.tb-pdf-page__grid-bar button'),
    ].find((b) => b.textContent.trim() === 'Вернуться к просмотру');
    expect(backToReadingBtn).toBeDefined();

    // Clicking «Вернуться к просмотру» exits grid mode back to reading view.
    backToReadingBtn!.click();
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__grid')).toBeNull();

    // Re-enter grid and click page 4 card to jump to page 4 and exit grid mode.
    button('Сетка страниц').click();
    fixture.detectChanges();
    button('Открыть страницу 4').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('.tb-pdf-page__grid')).toBeNull();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(4);
    });

    // Esc also exits grid mode.
    button('Сетка страниц').click();
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__grid')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__grid')).toBeNull();
  });

  it('downloads the textbook file', async () => {
    create();
    await flushTextbook();

    button('Скачать').click();
    const req = backend.expectOne('/api/teacher/textbooks/tb-1/file');
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    req.flush(blob);

    expect(fileSaver.save).toHaveBeenCalledWith(blob, 'Spotlight 5.pdf');
  });

  it('shows not-found state when textbook id is missing', () => {
    create();
    fixture.detectChanges();
    backend.expectOne('/api/teacher/textbooks').flush([]);
    fixture.detectChanges();

    expect(host().textContent).toContain('Учебник не найден');
    expect(fake.sources).toHaveLength(0);
  });

  it('shows non-PDF state with download action for Word documents', () => {
    create(undefined, { id: 'tb-2' });
    fixture.detectChanges();
    backend.expectOne('/api/teacher/textbooks').flush([aWorkbook({ id: 'tb-2' })]);
    fixture.detectChanges();

    expect(host().textContent).toContain('Просмотр доступен только для PDF');
    expect(fake.sources).toHaveLength(0);

    host().querySelector<HTMLButtonElement>('main button')?.click();
    const req = backend.expectOne('/api/teacher/textbooks/tb-2/file');
    const blob = new Blob(['docx']);
    req.flush(blob);
    expect(fileSaver.save).toHaveBeenCalledWith(blob, 'Тетрадь.docx');
  });

  it('shows load error state when PDF fails to load and retries', async () => {
    create(undefined, { failPdf: true });
    fixture.detectChanges();
    backend.expectOne('/api/teacher/textbooks').flush([aTextbook({ id: 'tb-1' })]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host().querySelector('[role="alert"]')).not.toBeNull();
    });
  });

  it('ignores cancelled render errors cleanly', async () => {
    const base = fakePdf(2);
    const cancellingEngine: FakePdf['engine'] = {
      isCancelledError: base.engine.isCancelledError,
      loadDocument: (source) => {
        const task = base.engine.loadDocument(source);
        return {
          ...task,
          promise: task.promise.then((doc) => ({
            ...doc,
            getPage: async (n) => {
              const p = await doc.getPage(n);
              return {
                ...p,
                render: () => {
                  const err = new Error('cancelled');
                  err.name = 'RenderingCancelledException';
                  return { promise: Promise.reject(err), cancel: () => undefined };
                },
              };
            },
          })),
        };
      },
    };
    create(2, { overrideEngine: cancellingEngine });
    fixture.detectChanges();
    backend.expectOne('/api/teacher/textbooks').flush([aTextbook({ id: 'tb-1' })]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('shows floating selection bar with To board, Create assignment and Clear actions', async () => {
    create();
    await flushTextbook([aTextbook({ id: 'tb-1', title: 'Spotlight 5', pageCount: 4 })]);

    expect(host().querySelector('.tb-pdf-page__selection-bar')).toBeNull();

    // Select pages 1-3 via checkboxes + Shift-click.
    const check1 = host().querySelector<HTMLInputElement>(
      'input[aria-label="Выбрать страницу 1"]',
    )!;
    const check3 = host().querySelector<HTMLInputElement>(
      'input[aria-label="Выбрать страницу 3"]',
    )!;
    check1.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    check3.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    fixture.detectChanges();

    const bar = host().querySelector<HTMLElement>('.tb-pdf-page__selection-bar');
    expect(bar).not.toBeNull();
    expect(bar?.textContent).toContain('Выбрано: с. 1-3');

    // «Создать задание» navigates to /teacher/homework/new with textbook & pages query params.
    const navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const barButtons = [...bar!.querySelectorAll<HTMLButtonElement>('button')];
    expect(barButtons.map((b) => b.textContent.trim())).toEqual([
      'На доску',
      'Создать задание',
      'Сбросить',
    ]);
    barButtons[1]!.click();
    expect(navigateSpy).toHaveBeenCalledWith(['/teacher/homework/new'], {
      queryParams: { textbook: 'tb-1', pages: '1-3' },
    });

    // «На доску» opens TextbookToBoardDialog pre-filled with 1-3.
    barButtons[0]!.click();
    fixture.detectChanges();
    backend.expectOne('/api/teacher/boards').flush([aBoard()]);
    await fixture.whenStable();
    fixture.detectChanges();
    const pagesInput = document.querySelector<HTMLInputElement>('#board-pages');
    expect(pagesInput?.value).toBe('1-3');
    expect(
      [...document.body.querySelectorAll<HTMLButtonElement>('button')].some((b) =>
        b.textContent.includes('Выбрать визуально'),
      ),
    ).toBe(false);
    expect(document.body.querySelector('tb-page-picker-dialog')).toBeNull();

    // «Сбросить» clears selection and hides the floating action bar.
    barButtons[2]!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.selection.count()).toBe(0);
    expect(host().querySelector('.tb-pdf-page__selection-bar')).toBeNull();
  });

  it('switches to Фрагмент mode, renders PNG crop to board or clipboard, and exits on Esc', async () => {
    create();
    await flushTextbook([aTextbook({ id: 'tb-1', title: 'Spotlight 5', pageCount: 4 })]);

    const png = new Blob(['png-snippet'], { type: 'image/png' });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(png);
    });
    const copyBlob = vi.spyOn(TestBed.inject(BoardClipboard), 'copyBlob').mockResolvedValue();
    const successToast = vi.spyOn(TestBed.inject(Snackbar), 'success');
    const errorToast = vi.spyOn(TestBed.inject(Snackbar), 'error');

    // Switch mode to «Фрагмент».
    const snippetBtn = [
      ...host().querySelectorAll<HTMLElement>('p-selectbutton .p-togglebutton'),
    ].find((btn) => btn.textContent.trim() === 'Фрагмент');
    expect(snippetBtn).toBeDefined();
    snippetBtn!.click();
    fixture.detectChanges();

    const textLayer = host().querySelector<HTMLElement>('.tb-pdf-page__text-layer')!;
    expect(textLayer.classList.contains('tb-pdf-page__text-layer--inactive')).toBe(true);

    const overlay = host().querySelector<HTMLElement>('tb-pdf-crop-overlay')!;
    expect(overlay).not.toBeNull();
    vi.spyOn(overlay, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));

    const dragArea = () => {
      const makeEvent = (type: string, clientX: number, clientY: number) => {
        const ev = new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX,
          clientY,
        });
        Object.defineProperty(ev, 'pointerId', { value: 1 });
        return ev;
      };
      overlay.dispatchEvent(makeEvent('pointerdown', 40, 60));
      overlay.dispatchEvent(makeEvent('pointermove', 240, 360));
      overlay.dispatchEvent(makeEvent('pointerup', 240, 360));
      fixture.detectChanges();
    };

    // Drag and click «Копировать».
    dragArea();
    const cropButtons = () => [
      ...overlay.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button'),
    ];
    cropButtons()[1]!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(copyBlob).toHaveBeenCalledWith(png);
    });
    expect(successToast).toHaveBeenCalledWith('Фрагмент скопирован в буфер обмена');
    expect(overlay.querySelector('[role="toolbar"]')).toBeNull();

    // Copy failure shows an error toast.
    copyBlob.mockRejectedValueOnce(new Error('no clipboard'));
    dragArea();
    cropButtons()[1]!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(errorToast).toHaveBeenCalled();
    });

    // Click «На доску» renders cropped PNG and opens ToBoardDialog.
    cropButtons()[0]!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const pending = backend.match('/api/teacher/boards');
      expect(pending.length).toBe(1);
      pending[0]!.flush([]);
    });

    // Render error when encoding PNG fails shows error toast for both copy and toBoard.
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(null);
    });
    errorToast.mockClear();
    cropButtons()[1]!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(errorToast).toHaveBeenCalledWith('Не удалось вырезать фрагмент страницы');
    });

    errorToast.mockClear();
    cropButtons()[0]!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(errorToast).toHaveBeenCalledWith('Не удалось вырезать фрагмент страницы');
    });

    // First Esc clears the active crop box; second Esc exits Фрагмент mode back to Текст.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(overlay.querySelector('[role="toolbar"]')).toBeNull();
    expect(host().querySelector('tb-pdf-crop-overlay')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(host().querySelector('tb-pdf-crop-overlay')).toBeNull();
    expect(textLayer.classList.contains('tb-pdf-page__text-layer--inactive')).toBe(false);
  });

  it('renders all page slots in continuous scroll, lazily renders via IntersectionObserver and syncs current page on scroll', async () => {
    let ioCallback: IntersectionObserverCallback | null = null;
    const observed: Element[] = [];
    const disconnect = vi.fn();

    class FakeIntersectionObserver implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb;
      }
      observe(target: Element): void {
        observed.push(target);
      }
      unobserve(): void {
        // noop
      }
      disconnect(): void {
        disconnect();
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }

    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    try {
      create(4);
      await flushTextbook([aTextbook({ id: 'tb-1', title: 'Spotlight 5', pageCount: 4 })]);

      const slots = [...host().querySelectorAll<HTMLElement>('.tb-pdf-page__sheet')];
      expect(slots).toHaveLength(4);
      expect(slots[0]?.style.width).toBe('595px');
      expect(slots[0]?.style.height).toBe('842px');
      expect(observed).toContain(slots[2]);

      // IntersectionObserver entering page 3 triggers lazy render of page 3.
      const rect = new DOMRect(0, 0, 595, 842);
      const entry: IntersectionObserverEntry = {
        target: slots[2]!,
        isIntersecting: true,
        boundingClientRect: rect,
        intersectionRatio: 1,
        intersectionRect: rect,
        rootBounds: rect,
        time: 0,
      };
      ioCallback!([entry], new FakeIntersectionObserver(() => undefined));
      await vi.waitFor(() => {
        expect(fake.textLayers.some((t) => t.pageNumber === 3)).toBe(true);
      });

      // Scrolling so page 3 is most visible updates header page input without calling scrollIntoView.
      const stage = host().querySelector<HTMLElement>('.tb-pdf-page__stage')!;
      vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 800, 900));
      vi.spyOn(slots[0]!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -1800, 595, 842));
      vi.spyOn(slots[1]!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -900, 595, 842));
      vi.spyOn(slots[2]!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 20, 595, 842));
      vi.spyOn(slots[3]!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 920, 595, 842));

      stage.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();

      const pageInput = host().querySelector<HTMLInputElement>(
        'input[aria-label="Номер страницы"]',
      )!;
      expect(pageInput.value).toBe('3');

      // Clicking Next page calls scrollIntoView on page 4's slot.
      const scrollSpy = vi.fn();
      slots[3]!.scrollIntoView = scrollSpy;
      button('Следующая страница').click();
      fixture.detectChanges();
      expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
      expect(pageInput.value).toBe('4');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('supports Ctrl+wheel and Ctrl+keyboard zoom without affecting inputs or plain scroll', async () => {
    create();
    await flushTextbook();

    const stage = host().querySelector<HTMLElement>('.tb-pdf-page__stage')!;
    const zoomLabel = () => host().querySelector('.tb-pdf-page__zoom-label')?.textContent.trim();
    expect(zoomLabel()).toBe('100%');

    // Plain wheel does not preventDefault or zoom.
    const plainWheel = new WheelEvent('wheel', { deltaY: -100, cancelable: true });
    stage.dispatchEvent(plainWheel);
    fixture.detectChanges();
    expect(plainWheel.defaultPrevented).toBe(false);
    expect(zoomLabel()).toBe('100%');

    // Ctrl + wheel up zooms in and prevents default browser zoom.
    const ctrlWheelIn = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, cancelable: true });
    stage.dispatchEvent(ctrlWheelIn);
    fixture.detectChanges();
    expect(ctrlWheelIn.defaultPrevented).toBe(true);
    expect(zoomLabel()).toBe('125%');

    // Meta + wheel down zooms out.
    const metaWheelOut = new WheelEvent('wheel', { deltaY: 100, metaKey: true, cancelable: true });
    stage.dispatchEvent(metaWheelOut);
    fixture.detectChanges();
    expect(metaWheelOut.defaultPrevented).toBe(true);
    expect(zoomLabel()).toBe('100%');

    // Keyboard Ctrl+=, Ctrl+-, Ctrl+0.
    const keyIn = new KeyboardEvent('keydown', { key: '=', ctrlKey: true, cancelable: true });
    document.dispatchEvent(keyIn);
    fixture.detectChanges();
    expect(keyIn.defaultPrevented).toBe(true);
    expect(zoomLabel()).toBe('125%');

    const keyReset = new KeyboardEvent('keydown', { key: '0', ctrlKey: true, cancelable: true });
    document.dispatchEvent(keyReset);
    fixture.detectChanges();
    expect(keyReset.defaultPrevented).toBe(true);
    expect(zoomLabel()).toBe('100%');

    const keyOut = new KeyboardEvent('keydown', { key: '-', ctrlKey: true, cancelable: true });
    document.dispatchEvent(keyOut);
    fixture.detectChanges();
    expect(keyOut.defaultPrevented).toBe(true);
    expect(zoomLabel()).toBe('75%');

    // Does not interfere with input fields.
    const pageInput = host().querySelector<HTMLInputElement>('input[aria-label="Номер страницы"]')!;
    const inputKey = new KeyboardEvent('keydown', {
      key: '+',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    pageInput.dispatchEvent(inputKey);
    fixture.detectChanges();
    expect(zoomLabel()).toBe('75%');
  });

  it('crops on any page sheet in continuous scroll and passes that page number to the board title', async () => {
    create();
    await flushTextbook([aTextbook({ id: 'tb-1', title: 'Spotlight 5', pageCount: 4 })]);

    const png = new Blob(['png-page-3'], { type: 'image/png' });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(png);
    });

    // Switch to Фрагмент mode.
    const snippetBtn = [
      ...host().querySelectorAll<HTMLElement>('p-selectbutton .p-togglebutton'),
    ].find((btn) => btn.textContent.trim() === 'Фрагмент');
    snippetBtn!.click();
    fixture.detectChanges();

    const overlays = [...host().querySelectorAll<HTMLElement>('tb-pdf-crop-overlay')];
    expect(overlays).toHaveLength(4);
    // Only the current page (page 1) displays the hint initially.
    expect(overlays[0]?.querySelector('.tb-pdf-crop__hint')).not.toBeNull();
    expect(overlays[2]?.querySelector('.tb-pdf-crop__hint')).toBeNull();

    // Drag directly on page 3's crop overlay while currentPage is still 1.
    const overlay3 = overlays[2]!;
    vi.spyOn(overlay3, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 600));
    const makeEvent = (type: string, clientX: number, clientY: number) => {
      const ev = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX,
        clientY,
      });
      Object.defineProperty(ev, 'pointerId', { value: 1 });
      return ev;
    };
    overlay3.dispatchEvent(makeEvent('pointerdown', 40, 60));
    overlay3.dispatchEvent(makeEvent('pointermove', 240, 360));
    overlay3.dispatchEvent(makeEvent('pointerup', 240, 360));
    fixture.detectChanges();

    const toBoardBtn = overlay3.querySelector<HTMLButtonElement>('[role="toolbar"] button')!;
    toBoardBtn.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      const pending = backend.match('/api/teacher/boards');
      expect(pending.length).toBe(1);
      pending[0]!.flush([]);
    });

    // Verify the snippet render targeted page 3.
    expect(fake.renders.at(-1)?.pageNumber).toBe(3);
  });

  it('serializes canvas renders during rapid zooming so previous render settles before next begins', async () => {
    const base = fakePdf(2);
    const activeCanvases = new Set<HTMLCanvasElement>();
    let concurrentViolations = 0;
    let releaseFirstZoom: (() => void) | null = null;
    let stageRenderCount = 0;

    const strictCanvasEngine: FakePdf['engine'] = {
      isCancelledError: base.engine.isCancelledError,
      loadDocument: (source) => {
        const task = base.engine.loadDocument(source);
        return {
          ...task,
          promise: task.promise.then((doc) => ({
            ...doc,
            getPage: async (n) => {
              const p = await doc.getPage(n);
              return {
                ...p,
                render: (opts) => {
                  const isStage = opts.canvas.classList.contains('tb-pdf-page__canvas');
                  if (!isStage) {
                    return p.render(opts);
                  }
                  stageRenderCount++;
                  if (activeCanvases.has(opts.canvas)) {
                    concurrentViolations++;
                    return {
                      promise: Promise.reject(new Error('Cannot use the same canvas')),
                      cancel: () => undefined,
                    };
                  }
                  if (stageRenderCount === 2) {
                    // Hold the first zoom render open until cancelled and released asynchronously.
                    activeCanvases.add(opts.canvas);
                    let rejectTask!: (err: Error) => void;
                    const promise = new Promise<void>((_, reject) => {
                      rejectTask = reject;
                    });
                    return {
                      promise,
                      cancel: () => {
                        releaseFirstZoom = () => {
                          activeCanvases.delete(opts.canvas);
                          const err = new Error('cancelled');
                          err.name = 'RenderingCancelledException';
                          rejectTask(err);
                        };
                      },
                    };
                  }
                  return p.render(opts);
                },
              };
            },
          })),
        };
      },
    };

    create(2, { overrideEngine: strictCanvasEngine });
    fixture.detectChanges();
    backend
      .expectOne('/api/teacher/textbooks')
      .flush([aTextbook({ id: 'tb-1', title: 'Spotlight 5', pageCount: 2 })]);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(stageRenderCount).toBe(1);
    });

    // Rapid zoom in twice while first zoom render is still active on the canvas.
    button('Увеличить').click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(stageRenderCount).toBe(2);
    });

    button('Увеличить').click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(releaseFirstZoom).not.toBeNull();
    });

    // Release the cancelled first zoom render; the final 150% render should now run cleanly.
    releaseFirstZoom!();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(stageRenderCount).toBe(3);
    });

    expect(concurrentViolations).toBe(0);
    expect(host().querySelector('[role="alert"]')).toBeNull();
    expect(host().querySelector('.tb-pdf-page__zoom-label')?.textContent.trim()).toBe('150%');
  });
});
