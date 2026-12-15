import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { bodyText, buttonByText } from '@testing/dom';
import { FakePdf, fakePdf } from '@testing/pdf-fake';
import { testProviders } from '@testing/setup';
import { PagePickerDialog } from './page-picker-dialog';
import { PDF_IMPORTS, PdfDocument, PdfEngine, PdfLoadingTask } from './pdf-loader';

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('PagePickerDialog', () => {
  let fixture: ComponentFixture<PagePickerDialog>;
  let fake: FakePdf;
  let picked: string[];
  let engineOverride: (() => Promise<PdfEngine>) | null;

  beforeEach(async () => {
    fake = fakePdf(6);
    picked = [];
    engineOverride = null;

    TestBed.configureTestingModule({
      imports: [PagePickerDialog],
      providers: [
        ...testProviders(),
        {
          provide: PDF_IMPORTS,
          useValue: () => (engineOverride ? engineOverride() : Promise.resolve(fake.engine)),
        },
      ],
    });
    fixture = TestBed.createComponent(PagePickerDialog);
    fixture.componentInstance.picked.subscribe((ranges) => picked.push(ranges));
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
  });

  async function openDialog(
    options: {
      textbookId?: string;
      title?: string;
      pageCount?: number | null;
      initialPages?: string;
      maxPages?: number;
    } = {},
  ): Promise<void> {
    fixture.componentRef.setInput('textbookId', options.textbookId ?? 'tb-1');
    fixture.componentRef.setInput('title', options.title ?? 'Spotlight 5');
    fixture.componentRef.setInput(
      'pageCount',
      options.pageCount === undefined ? 6 : options.pageCount,
    );
    fixture.componentRef.setInput('initialPages', options.initialPages ?? '');
    if (options.maxPages !== undefined) {
      fixture.componentRef.setInput('maxPages', options.maxPages);
    }
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('loads thumbnails lazily, pre-selects initialPages, supports click & Shift-click, and emits normalized ranges', async () => {
    const auth = TestBed.inject(AuthService);
    vi.spyOn(auth, 'accessToken').mockReturnValue('secret-token');

    await openDialog({ initialPages: '5, 2-3' });

    expect(fake.sources).toEqual([
      {
        url: '/api/teacher/textbooks/tb-1/file',
        httpHeaders: { Authorization: 'Bearer secret-token' },
      },
    ]);
    expect(bodyText()).toContain('Spotlight 5');
    expect(bodyText()).toContain('Выбрано: с. 2-3, 5');

    // Click page 1 card to add it, then Shift-click page 4 card to toggle 1..4.
    const cards = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.tb-pdf-thumb__open'),
    );
    expect(cards).toHaveLength(6);

    cards[0]?.click();
    fixture.detectChanges();
    expect(bodyText()).toContain('Выбрано: с. 1-3, 5');

    cards[3]?.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    expect(bodyText()).toContain('Выбрано: с. 1-5');

    // Apply emits normalized ranges and closes the dialog, destroying the PDF document.
    buttonByText(document.body, 'Выбрать').click();
    await fixture.whenStable();
    await flushMicrotasks();

    expect(picked).toEqual(['1-5']);
    expect(fixture.componentInstance.visible()).toBe(false);
    expect(fake.destroyedDocuments).toBe(1);
  });

  it('supports clearing selection to emit empty string (whole textbook) and cancel without emitting', async () => {
    await openDialog({ title: '', initialPages: '2-3' });
    expect(bodyText()).toContain('Выбор страниц');
    expect(bodyText()).toContain('Выбрано: с. 2-3');

    buttonByText(document.body, 'Сбросить').click();
    fixture.detectChanges();
    expect(bodyText()).toContain('Весь учебник');

    buttonByText(document.body, 'Выбрать').click();
    await fixture.whenStable();
    expect(picked).toEqual(['']);
    expect(fixture.componentInstance.visible()).toBe(false);

    // Reopen and cancel: no second emit.
    await openDialog({ initialPages: '1' });
    buttonByText(document.body, 'Отмена').click();
    await fixture.whenStable();
    expect(picked).toEqual(['']);
    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('clamps pre-selected pages past document pageCount and ignores malformed initialPages', async () => {
    await openDialog({ pageCount: null, initialPages: '2, 99' });
    expect(bodyText()).toContain('Выбрано: с. 2');

    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();

    await openDialog({ initialPages: 'not-a-range' });
    expect(bodyText()).toContain('Весь учебник');
  });

  it('shows a limit error and disables Apply when selection exceeds maxPages', async () => {
    await openDialog({ maxPages: 2, initialPages: '1-3' });

    expect(bodyText()).toContain('Выбрано 3 с. — можно не больше 2.');
    const applyButton = buttonByText(document.body, 'Выбрать');
    expect(applyButton.disabled).toBe(true);

    // Uncheck page 3 via checkbox -> back within limit.
    const checkboxes = Array.from(
      document.body.querySelectorAll<HTMLInputElement>('.tb-pdf-thumb__check'),
    );
    checkboxes[2]?.click();
    fixture.detectChanges();

    expect(bodyText()).not.toContain('можно не больше');
    expect(buttonByText(document.body, 'Выбрать').disabled).toBe(false);
  });

  it('shows LoadState error on PDF load failure and retries cleanly', async () => {
    let shouldFail = true;
    engineOverride = () =>
      shouldFail ? Promise.reject(new Error('network down')) : Promise.resolve(fake.engine);

    await openDialog();
    expect(bodyText()).toContain('Не удалось загрузить страницы учебника');
    expect(buttonByText(document.body, 'Выбрать').disabled).toBe(true);

    shouldFail = false;
    buttonByText(document.body, 'Повторить').click();
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(document.body.querySelectorAll('.tb-pdf-thumb')).toHaveLength(6);
    expect(buttonByText(document.body, 'Выбрать').disabled).toBe(false);
  });

  it('destroys in-flight loading task when closed before PDF resolves', async () => {
    let resolveDoc!: (doc: PdfDocument) => void;
    let taskDestroyed = 0;
    let docDestroyed = 0;

    engineOverride = () =>
      Promise.resolve({
        loadDocument(): PdfLoadingTask {
          return {
            promise: new Promise<PdfDocument>((resolve) => {
              resolveDoc = resolve;
            }),
            destroy() {
              taskDestroyed++;
              return Promise.resolve();
            },
          };
        },
        isCancelledError: () => false,
      });

    await openDialog();
    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();
    await flushMicrotasks();

    expect(taskDestroyed).toBe(1);

    // Late resolution after close is immediately destroyed.
    resolveDoc({
      numPages: 2,
      getPage: () => Promise.reject(new Error('unused')),
      destroy: () => {
        docDestroyed++;
        return Promise.resolve();
      },
    });
    await flushMicrotasks();
    expect(docDestroyed).toBe(1);
  });
});
