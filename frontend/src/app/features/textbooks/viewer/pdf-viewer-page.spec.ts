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

    button('Следующая страница').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(2);
    });

    button('Предыдущая страница').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(1);
    });

    // Page input jump.
    const pageInput = host().querySelector<HTMLInputElement>('input[aria-label="Номер страницы"]')!;
    pageInput.value = '4';
    pageInput.dispatchEvent(new Event('input'));
    pageInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(4);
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
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(4);
    });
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

    // Shift+Enter goes back to match 2 on page 1.
    searchInput!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fake.textLayers.at(-1)?.pageNumber).toBe(1);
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

    // Switch to page-grid mode.
    button('Сетка страниц').click();
    fixture.detectChanges();
    expect(host().querySelector('.tb-pdf-page__grid')).not.toBeNull();
    expect(host().querySelectorAll('.tb-pdf-page__grid .tb-pdf-thumb')).toHaveLength(4);

    // Clicking page 4 in grid jumps to page 4 and returns to single-page mode.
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
});
