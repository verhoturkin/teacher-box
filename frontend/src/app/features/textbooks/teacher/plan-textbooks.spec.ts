import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { buttonByText, hostElement, readableText } from '@testing/dom';
import { fakePdf } from '@testing/pdf-fake';
import { testProviders } from '@testing/setup';
import { PickedTextbook } from '../data-access/textbooks.models';
import { PDF_IMPORTS } from '../viewer/pdf-loader';
import { PlanTextbooks } from './plan-textbooks';

describe('PlanTextbooks', () => {
  const pdfBound: PickedTextbook = {
    textbookId: 'tb-1',
    kind: 'TEXTBOOK',
    title: 'Spotlight 5',
    courseName: null,
    format: 'PDF',
    pageCount: 120,
    pages: '12-14',
  };
  const pdfWhole: PickedTextbook = {
    ...pdfBound,
    textbookId: 'tb-2',
    title: 'Grammar',
    pages: null,
  };
  const docBook: PickedTextbook = {
    ...pdfBound,
    textbookId: 'tb-3',
    kind: 'WORKBOOK',
    title: 'Тетрадь',
    format: 'DOCUMENT',
    pageCount: 48,
    pages: null,
  };

  it('links bound PDFs to the viewer with ?page=N when pages are set and keeps non-PDFs plain', async () => {
    const pdf = fakePdf(15);
    TestBed.configureTestingModule({
      imports: [PlanTextbooks],
      providers: [
        ...testProviders(),
        { provide: PDF_IMPORTS, useValue: () => Promise.resolve(pdf.engine) },
      ],
    });
    const fixture = TestBed.createComponent(PlanTextbooks);
    fixture.componentRef.setInput('textbooks', [pdfBound, pdfWhole, docBook]);
    await fixture.whenStable();
    const host = hostElement(fixture);

    const boundLink = host.querySelector<HTMLAnchorElement>('a[aria-label="Открыть Spotlight 5"]');
    const wholeLink = host.querySelector<HTMLAnchorElement>('a[aria-label="Открыть Grammar"]');
    expect(boundLink?.getAttribute('href')).toBe('/teacher/textbooks/tb-1?page=12');
    expect(boundLink?.getAttribute('target')).toBe('_blank');
    expect(wholeLink?.getAttribute('href')).toBe('/teacher/textbooks/tb-2');
    expect(host.querySelector('a[aria-label="Открыть Тетрадь"]')).toBeNull();
    expect(readableText(host)).toContain('Тетрадь');

    const edited: PickedTextbook[] = [];
    const removed: PickedTextbook[] = [];
    const visuallyPicked: PickedTextbook[] = [];
    fixture.componentInstance.edit.subscribe((book) => edited.push(book));
    fixture.componentInstance.remove.subscribe((book) => removed.push(book));
    fixture.componentInstance.pagesPicked.subscribe((book) => visuallyPicked.push(book));

    buttonByText(host, 'Изменить страницы: Spotlight 5').click();
    buttonByText(host, 'Убрать Тетрадь').click();
    expect(edited.map((book) => book.textbookId)).toEqual(['tb-1']);
    expect(removed.map((book) => book.textbookId)).toEqual(['tb-3']);

    // Visual picker button only for multi-page PDFs (not for Word documents).
    expect(host.querySelector('button[aria-label="Выбрать визуально: Тетрадь"]')).toBeNull();
    buttonByText(host, 'Выбрать визуально: Grammar').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    const cards = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('.tb-pdf-thumb__open'),
    );
    cards[0]?.click();
    cards[1]?.click();
    fixture.detectChanges();
    buttonByText(document.body, 'Выбрать').click();
    await fixture.whenStable();
    expect(visuallyPicked).toEqual([expect.objectContaining({ textbookId: 'tb-2', pages: '1-2' })]);

    // Clearing selection emits pages: null.
    buttonByText(host, 'Выбрать визуально: Spotlight 5').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    buttonByText(document.body, 'Сбросить').click();
    fixture.detectChanges();
    buttonByText(document.body, 'Выбрать').click();
    await fixture.whenStable();
    expect(visuallyPicked[1]).toEqual(expect.objectContaining({ textbookId: 'tb-1', pages: null }));
    fixture.destroy();
  });

  it('opens bound audio and video items in MediaPlayerDialog', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:plan-video');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ imports: [PlanTextbooks], providers: testProviders() });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PlanTextbooks);
    const videoBook: PickedTextbook = {
      textbookId: 'tb-vid',
      kind: 'VIDEO',
      title: 'Разбор темы',
      courseName: null,
      format: 'VIDEO',
      pageCount: null,
      pages: null,
    };
    fixture.componentRef.setInput('textbooks', [videoBook]);
    await fixture.whenStable();
    const host = hostElement(fixture);

    expect(readableText(host)).toContain('Видео');
    expect(readableText(host)).not.toContain('весь учебник');
    buttonByText(host, 'Открыть Разбор темы').click();
    await fixture.whenStable();
    backend
      .expectOne('/api/teacher/textbooks/tb-vid/file')
      .flush(new Blob(['mp4'], { type: 'video/mp4' }));
    await fixture.whenStable();
    expect(document.body.querySelector('video')).not.toBeNull();
    backend.verify();
    fixture.destroy();
  });

  it('renders nothing when empty', async () => {
    TestBed.configureTestingModule({ imports: [PlanTextbooks], providers: testProviders() });
    const fixture = TestBed.createComponent(PlanTextbooks);
    fixture.componentRef.setInput('textbooks', []);
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('ul')).toBeNull();
  });
});
