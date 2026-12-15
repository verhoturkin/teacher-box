import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { aTextbook, aWorkbook } from '@testing/textbooks-fixtures';
import { bodyText, buttonByText, requireElement, settleFiles } from '@testing/dom';
import { formData } from '@testing/form-data';
import { testProviders } from '@testing/setup';
import { Textbook } from '../data-access/textbooks.models';
import { TextbookDialog } from './textbook-dialog';

describe('TextbookDialog', () => {
  let fixture: ComponentFixture<TextbookDialog>;
  let backend: HttpTestingController;
  let saved: Textbook[];

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [TextbookDialog], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TextbookDialog);
    saved = [];
    fixture.componentInstance.saved.subscribe((textbook) => saved.push(textbook));
    fixture.componentRef.setInput('students', [{ id: 's-1', name: 'Мария' }]);
    fixture.componentRef.setInput('groups', [{ id: 'g-1', name: 'ОГЭ' }]);
    fixture.componentRef.setInput('courses', [
      { id: 'c-1', name: 'Английский' },
      { id: 'c-2', name: 'ОГЭ' },
    ]);
    await fixture.whenStable();
  });

  afterEach(() => {
    backend.verify();
    fixture.destroy();
  });

  async function open(textbook: Textbook | null = null): Promise<TextbookDialog> {
    fixture.componentRef.setInput('textbook', textbook);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  async function pick(file: File): Promise<void> {
    const input = requireElement(document.body, 'input[type="file"]', HTMLInputElement);
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settleFiles();
    await fixture.whenStable();
  }

  it('adds a textbook only with a file; the title comes from the file name', async () => {
    const dialog = await open();
    expect(bodyText()).toContain('Новый учебник');

    buttonByText(document.body, 'Добавить').click();
    await fixture.whenStable();
    expect(bodyText()).toContain('Выберите файл.');
    backend.expectNone('/api/teacher/textbooks');

    await pick(new File(['%PDF-'], 'Spotlight 5.pdf'));
    expect(dialog.form.controls.title.value).toBe('Spotlight 5');
    expect(bodyText()).toContain('Spotlight 5.pdf');
    expect(document.body.querySelector('#textbook-pages')).toBeNull();
    dialog.form.patchValue({
      members: [
        { kind: 'STUDENT', id: 's-1' },
        { kind: 'GROUP', id: 'g-1' },
      ],
    });

    buttonByText(document.body, 'Добавить').click();
    const create = backend.expectOne({ method: 'POST', url: '/api/teacher/textbooks' });
    const form = formData(create.request.body);
    expect(form.get('title')).toBe('Spotlight 5');
    expect(form.has('courseId')).toBe(false);
    expect(form.has('pageCount')).toBe(false);
    expect(form.getAll('studentIds')).toEqual(['s-1']);
    expect(form.getAll('groupIds')).toEqual(['g-1']);
    create.flush(aTextbook());
    expect(saved).toEqual([aTextbook()]);
    expect(dialog.visible()).toBe(false);
  });

  it('asks for the pages of a Word file, accepts large files and refuses unsupported types', async () => {
    const dialog = await open();
    dialog.form.patchValue({ title: 'Своё название' });
    await pick(new File(['x'], 'Тетрадь.txt'));
    expect(dialog.form.controls.title.value).toBe('Своё название');
    expect(bodyText()).toContain('«Тетрадь.txt»');
    buttonByText(document.body, 'Добавить').click();
    backend.expectNone('/api/teacher/textbooks');

    const huge = new File(['PK'], 'Тетрадь.docx');
    Object.defineProperty(huge, 'size', { value: 150 * 1024 * 1024 });
    await pick(huge);
    expect(document.body.querySelector('#textbook-pages')).not.toBeNull();
    dialog.form.patchValue({ pageCount: 48 });
    buttonByText(document.body, 'Добавить').click();
    const create = backend.expectOne({ method: 'POST', url: '/api/teacher/textbooks' });
    expect(formData(create.request.body).get('pageCount')).toBe('48');
    create.flush(null, { status: 422, statusText: 'Unprocessable' });
    await fixture.whenStable();
    expect(bodyText()).toContain('Не удалось сохранить');
    expect(dialog.visible()).toBe(true);
  });

  it('starts a new textbook with the course given, an edited one with its own', async () => {
    fixture.componentRef.setInput('course', 'c-2');
    const dialog = await open();
    expect(dialog.form.controls.courseId.value).toBe('c-2');
    dialog.visible.set(false);
    await fixture.whenStable();
    await open(aTextbook({ courseId: 'c-1' }));
    expect(dialog.form.controls.courseId.value).toBe('c-1');
  });

  it('gives a new textbook a course and «Ученики курса»', async () => {
    const dialog = await open();
    expect(bodyText()).toContain('Курс');
    await pick(new File(['%PDF-'], 'A2.pdf'));
    dialog.form.patchValue({ courseId: 'c-1', members: [{ kind: 'COURSE', id: 'c-2' }] });
    buttonByText(document.body, 'Добавить').click();
    const create = backend.expectOne({ method: 'POST', url: '/api/teacher/textbooks' });
    const form = formData(create.request.body);
    expect(form.get('courseId')).toBe('c-1');
    expect(form.getAll('courseIds')).toEqual(['c-2']);
    expect(form.getAll('studentIds')).toEqual([]);
    create.flush(aTextbook());
  });

  it('changes a textbook, keeping members that left, its course and «Ученики курса»', async () => {
    const dialog = await open(
      aWorkbook({
        members: [
          { type: 'STUDENT', id: 'gone', name: null },
          { type: 'COURSE', id: 'c-2', name: 'ОГЭ' },
        ],
        courseId: 'c-1',
        courseName: 'Английский',
        version: 2,
      }),
    );
    expect(bodyText()).toContain('Изменить учебник');
    expect(document.body.querySelector('input[type="file"]')).toBeNull();
    expect(dialog.studentOptions()).toEqual([
      { id: 's-1', name: 'Мария' },
      { id: 'gone', name: 'Нет в списке' },
    ]);
    expect(dialog.form.controls.pageCount.value).toBe(48);
    expect(dialog.form.controls.members.value).toEqual([
      { kind: 'STUDENT', id: 'gone' },
      { kind: 'COURSE', id: 'c-2' },
    ]);
    expect(dialog.form.controls.courseId.value).toBe('c-1');
    expect(dialog.courseMembers()).toEqual([
      { id: 'c-1', name: 'Английский' },
      { id: 'c-2', name: 'ОГЭ' },
    ]);
    dialog.form.patchValue({ pageCount: 50 });

    buttonByText(document.body, 'Сохранить').click();
    const change = backend.expectOne({ method: 'PUT', url: '/api/teacher/textbooks/tb-2' });
    expect(change.request.body).toEqual({
      kind: 'WORKBOOK',
      title: 'Рабочая тетрадь',
      courseId: 'c-1',
      pageCount: 50,
      studentIds: ['gone'],
      groupIds: [],
      courseIds: ['c-2'],
      version: 2,
    });
    change.flush(aWorkbook());
    expect(saved).toHaveLength(1);
  });

  it('does not send the pages of a PDF', async () => {
    const dialog = await open(aTextbook());
    expect(dialog.form.controls.pageCount.value).toBeNull();
    buttonByText(document.body, 'Сохранить').click();
    const change = backend.expectOne({ method: 'PUT', url: '/api/teacher/textbooks/tb-1' });
    expect(change.request.body).toMatchObject({ pageCount: null, groupIds: ['g-1'] });
    change.flush(aTextbook());
  });

  it('auto-selects VIDEO or AUDIO kind from the picked file and hides page count', async () => {
    const dialog = await open();
    await pick(new File(['mp4'], 'Разбор.mp4', { type: 'video/mp4' }));
    expect(dialog.form.controls.kind.value).toBe('VIDEO');
    expect(dialog.form.controls.title.value).toBe('Разбор');
    expect(document.body.querySelector('#textbook-pages')).toBeNull();

    await pick(new File(['mp3'], 'Аудио 1.mp3', { type: 'audio/mpeg' }));
    expect(dialog.form.controls.kind.value).toBe('AUDIO');
    expect(document.body.querySelector('#textbook-pages')).toBeNull();

    await pick(new File(['%PDF-'], 'Книга.pdf', { type: 'application/pdf' }));
    expect(dialog.form.controls.kind.value).toBe('TEXTBOOK');

    await pick(new File(['mp4'], 'Урок.mp4', { type: 'video/mp4' }));
    expect(dialog.form.controls.kind.value).toBe('VIDEO');
    expect(
      requireElement(
        document.body,
        'tb-filter-chips .tb-filter-chip[aria-pressed="true"]',
        HTMLElement,
      ).textContent,
    ).toContain('Видео');
    buttonByText(document.body, 'Добавить').click();
    const create = backend.expectOne({ method: 'POST', url: '/api/teacher/textbooks' });
    const form = formData(create.request.body);
    expect(form.get('kind')).toBe('VIDEO');
    expect(form.has('pageCount')).toBe(false);
    create.flush(aTextbook({ kind: 'VIDEO', format: 'VIDEO', pageCount: null, hasCover: false }));
  });

  it('lets the teacher pick any of the 5 kinds via filter chips without tb-field__header', async () => {
    const dialog = await open();
    const chips = requireElement(document.body, 'tb-filter-chips[aria-label="Вид"]', HTMLElement);
    expect(chips.closest('.tb-field')?.classList.contains('tb-field__header')).toBe(false);
    expect(
      Array.from(chips.querySelectorAll('button'), (button) => button.textContent.trim()),
    ).toEqual(['Учебник', 'Рабочая тетрадь', 'Аудио', 'Видео', 'Другое']);

    buttonByText(chips, 'Рабочая тетрадь').click();
    await fixture.whenStable();
    expect(dialog.form.controls.kind.value).toBe('WORKBOOK');
    expect(dialog.form.dirty).toBe(true);
    expect(
      requireElement(chips, '.tb-filter-chip[aria-pressed="true"]', HTMLElement).textContent,
    ).toContain('Рабочая тетрадь');

    await pick(new File(['%PDF-'], 'Тетрадь.pdf'));
    buttonByText(document.body, 'Добавить').click();
    const create = backend.expectOne({ method: 'POST', url: '/api/teacher/textbooks' });
    expect(formData(create.request.body).get('kind')).toBe('WORKBOOK');
    create.flush(aWorkbook());
  });
});
