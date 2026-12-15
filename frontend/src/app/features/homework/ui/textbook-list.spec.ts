import { TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';
import { boundTextbook } from '@testing/homework-fixtures';
import { buttonByText, hostElement, readableText } from '@testing/dom';
import { BoundTextbook } from '../data-access/homework.models';
import { TextbookList } from './textbook-list';

describe('TextbookList', () => {
  it('renders nothing when empty and keeps the title plain unless openable, downloadable or editable', async () => {
    TestBed.configureTestingModule({ imports: [TextbookList], providers: [providePrimeNG()] });
    const fixture = TestBed.createComponent(TextbookList);
    fixture.componentRef.setInput('textbooks', []);
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('ul')).toBeNull();

    fixture.componentRef.setInput('textbooks', [boundTextbook()]);
    await fixture.whenStable();
    const host = hostElement(fixture);
    expect(readableText(host)).toContain('Spotlight 5');
    expect(host.querySelector('button[aria-label="Открыть Spotlight 5"]')).toBeNull();

    const opened: BoundTextbook[] = [];
    fixture.componentInstance.opened.subscribe((book) => opened.push(book));
    fixture.componentRef.setInput('openable', true);
    await fixture.whenStable();
    buttonByText(host, 'Открыть Spotlight 5').click();
    expect(opened.map((book) => book.textbookId)).toEqual(['tb-1']);
  });

  it('supports student download mode and teacher edit mode', async () => {
    TestBed.configureTestingModule({ imports: [TextbookList], providers: [providePrimeNG()] });
    const fixture = TestBed.createComponent(TextbookList);
    const pdf = boundTextbook({ textbookId: 'tb-1', format: 'PDF' });
    const doc = boundTextbook({ textbookId: 'tb-2', title: 'Тетрадь', format: 'DOCUMENT' });
    fixture.componentRef.setInput('textbooks', [pdf, doc]);
    fixture.componentRef.setInput('downloadable', true);
    await fixture.whenStable();
    const host = hostElement(fixture);

    const opened: string[] = [];
    const downloaded: string[] = [];
    fixture.componentInstance.opened.subscribe((book) => opened.push(book.textbookId));
    fixture.componentInstance.download.subscribe((book) => downloaded.push(book.textbookId));

    buttonByText(host, 'Открыть Spotlight 5').click();
    buttonByText(host, 'Скачать Spotlight 5').click();
    expect(opened).toEqual(['tb-1']);
    expect(downloaded).toEqual(['tb-1']);

    fixture.componentRef.setInput('downloadable', false);
    fixture.componentRef.setInput('editable', true);
    await fixture.whenStable();

    const toBoard: string[] = [];
    const edited: string[] = [];
    const removed: string[] = [];
    fixture.componentInstance.toBoard.subscribe((book) => toBoard.push(book.textbookId));
    fixture.componentInstance.edit.subscribe((book) => edited.push(book.textbookId));
    fixture.componentInstance.remove.subscribe((book) => removed.push(book.textbookId));

    buttonByText(host, 'На доску: Spotlight 5').click();
    expect(host.querySelector('button[aria-label="На доску: Тетрадь"]')).toBeNull();
    buttonByText(host, 'Страницы: Spotlight 5').click();
    buttonByText(host, 'Убрать из задания: Тетрадь').click();
    expect(toBoard).toEqual(['tb-1']);
    expect(edited).toEqual(['tb-1']);
    expect(removed).toEqual(['tb-2']);
  });
});
