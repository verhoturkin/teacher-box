import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { providePrimeNG } from 'primeng/config';
import { buttonByText, hostElement, readableText } from '@testing/dom';
import { PickedTextbook } from '../data-access/textbooks.models';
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
    TestBed.configureTestingModule({
      imports: [PlanTextbooks],
      providers: [provideRouter([]), providePrimeNG()],
    });
    const fixture = TestBed.createComponent(PlanTextbooks);
    fixture.componentRef.setInput('textbooks', [pdfBound, pdfWhole, docBook]);
    await fixture.whenStable();
    const host = hostElement(fixture);

    const boundLink = host.querySelector<HTMLAnchorElement>('a[aria-label="Открыть Spotlight 5"]');
    const wholeLink = host.querySelector<HTMLAnchorElement>('a[aria-label="Открыть Grammar"]');
    expect(boundLink?.getAttribute('href')).toBe('/teacher/textbooks/tb-1?page=12');
    expect(wholeLink?.getAttribute('href')).toBe('/teacher/textbooks/tb-2');
    expect(host.querySelector('a[aria-label="Открыть Тетрадь"]')).toBeNull();
    expect(readableText(host)).toContain('Тетрадь');

    const edited: PickedTextbook[] = [];
    const removed: PickedTextbook[] = [];
    fixture.componentInstance.edit.subscribe((book) => edited.push(book));
    fixture.componentInstance.remove.subscribe((book) => removed.push(book));

    buttonByText(host, 'Изменить страницы: Spotlight 5').click();
    buttonByText(host, 'Убрать Тетрадь').click();
    expect(edited.map((book) => book.textbookId)).toEqual(['tb-1']);
    expect(removed.map((book) => book.textbookId)).toEqual(['tb-3']);
  });

  it('renders nothing when empty', async () => {
    TestBed.configureTestingModule({ imports: [PlanTextbooks], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PlanTextbooks);
    fixture.componentRef.setInput('textbooks', []);
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('ul')).toBeNull();
  });
});
