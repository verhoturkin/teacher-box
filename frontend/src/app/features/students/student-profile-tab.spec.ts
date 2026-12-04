import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FormControl } from '@angular/forms';
import { ledger } from '@testing/billing-fixtures';
import { buttonByText, hostElement, readableText, requireElement, typeInto } from '@testing/dom';
import { aStudent, aTag } from '@testing/identity-fixtures';
import { aCourse } from '@testing/textbooks-fixtures';
import { testProviders } from '@testing/setup';
import { UnsavedChanges } from '@core/routing/unsaved-changes';
import { Student } from '@features/identity/parts';
import { CourseField } from '@features/textbooks/parts';
import { StudentProfileTab } from './student-profile-tab';
import { StudentTagsFields } from './student-tags-fields';

const MARIA = aStudent({
  id: 's-1',
  displayName: 'Мария',
  email: 'maria@example.com',
  note: '5 класс',
  color: 'GREEN',
  version: 2,
});
const LEVEL = aTag({
  id: 'level',
  name: 'Уровень',
  values: [
    { id: 'a1', label: 'A1' },
    { id: 'b1', label: 'B1' },
  ],
});
const A2 = aCourse({ id: 'c-a2', name: 'A2' });

describe('StudentProfileTab', () => {
  let fixture: ComponentFixture<StudentProfileTab>;
  let backend: HttpTestingController;
  let host: HTMLElement;

  async function render(student: Student = MARIA): Promise<void> {
    TestBed.configureTestingModule({ imports: [StudentProfileTab], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentProfileTab);
    fixture.componentRef.setInput('student', student);
    fixture.componentRef.setInput('courses', [A2]);
    host = hostElement(fixture);
    await fixture.whenStable();
    await flushParts();
  }

  /** The tags, the price card, «Связь» and «Родители» read their own data: their specs check them. */
  async function flushParts(id = 's-1'): Promise<void> {
    backend.match('/api/teacher/tags').forEach((request) => {
      request.flush([LEVEL]);
    });
    backend.match(`/api/teacher/students/${id}/guardians`).forEach((request) => {
      request.flush([]);
    });
    backend.match(`/api/teacher/notifications/students/${id}`).forEach((request) => {
      request.flush({ studentId: id, channels: [], failedDeliveries: 0 });
    });
    await fixture.whenStable();
    backend.match(`/api/teacher/billing/students/${id}/visibility`).forEach((request) => {
      request.flush({ studentId: id, guardiansOnly: false, hasGuardians: false });
    });
    backend.match(`/api/teacher/billing/students/${id}`).forEach((request) => {
      request.flush(ledger({ studentId: id }));
    });
    for (const request of backend.match((request) => request.url.includes('/meetings/'))) {
      request.flush(request.request.url.endsWith('/calls') ? { status: 'OFF', rooms: [] } : []);
    }
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture.destroy();
    backend.verify();
  });

  function field(id: string): HTMLInputElement {
    return requireElement(host, `#${id}`, HTMLInputElement);
  }

  function saveRow(): HTMLElement | null {
    return host.querySelector<HTMLElement>('.tb-save-row');
  }

  function save(): void {
    const row = saveRow();
    if (row === null) {
      throw new Error('no save row');
    }
    buttonByText(row, 'Сохранить').click();
  }

  function courseControl(): FormControl<string | null> {
    return fixture.debugElement
      .query(By.directive(CourseField))
      .injector.get(CourseField)
      .control();
  }

  async function chooseLevel(value: string | null): Promise<void> {
    const tags = fixture.debugElement
      .query(By.directive(StudentTagsFields))
      .injector.get(StudentTagsFields);
    tags.choose(LEVEL, value);
    await fixture.whenStable();
  }

  it('is one form of data, lessons with the course, and tags; then price, contact, parents, sign-in', async () => {
    await render();
    const titles = Array.from(host.querySelectorAll('.p-card-title')).map((title) =>
      readableText(title),
    );

    expect(titles).toEqual([
      'Данные ученика',
      'Занятия',
      expect.stringContaining('Теги'),
      'Что увидит ИИ',
      'Цена занятия',
      'Связь',
      'Родители',
      'Вход в кабинет',
    ]);
    const form = requireElement(host, 'form', HTMLFormElement);
    expect(form.querySelector('#course-s-1')).not.toBeNull();
    expect(form.querySelector('tb-student-tags-fields')).not.toBeNull();
    expect(form.textContent).not.toContain('Связь');
    expect(field('profile-name').value).toBe('Мария');
    expect(field('profile-email').value).toBe('maria@example.com');
    expect(requireElement(host, '#profile-note', HTMLTextAreaElement).value).toBe('5 класс');
    expect(
      requireElement(host, 'tb-label-color-field .p-select', HTMLElement).textContent,
    ).toContain('Зелёный');
    expect(field('profile-name').closest('.tb-field')?.classList).toContain('tb-field--required');
    // the messengers and the video meeting in one card
    const contact = requireElement(host, 'tb-student-channels', HTMLElement).closest('p-card');
    expect(contact?.querySelector('tb-room-panel')).not.toBeNull();
    expect(contact?.textContent).toContain('Видеовстреча');
  });

  it('shows the save row only while the form differs, «Отмена» brings back the saved student', async () => {
    await render();
    const unsaved = TestBed.inject(UnsavedChanges);
    expect(saveRow()).toBeNull();
    expect(unsaved.dirty()).toBe(false);

    typeInto(field('profile-phone'), '+7 900');
    await chooseLevel('a1');
    courseControl().setValue('c-a2');
    await fixture.whenStable();

    expect(saveRow()?.classList).toContain('tb-bottom-actions');
    expect(readableText(saveRow() ?? host)).toContain('Есть несохранённые изменения');
    expect(unsaved.dirty()).toBe(true);
    buttonByText(saveRow() ?? host, 'Отмена').click();
    await fixture.whenStable();
    expect(field('profile-phone').value).toBe('');
    expect(courseControl().value).toBeNull();
    expect(saveRow()).toBeNull();
    expect(unsaved.dirty()).toBe(false);
  });

  it('writes the profile, the tags and the course with one «Сохранить»', async () => {
    await render();
    const saved: Student[] = [];
    const courses: (string | null)[] = [];
    fixture.componentInstance.saved.subscribe((student) => saved.push(student));
    fixture.componentInstance.courseChanged.subscribe((id) => courses.push(id));

    typeInto(field('profile-email'), '');
    typeInto(field('profile-topic'), ' Физика ');
    await fixture.whenStable();
    requireElement(host, 'tb-label-color-field .p-select', HTMLElement).click();
    await fixture.whenStable();
    requireElement(document.body, 'li[aria-label="Синий"]', HTMLElement).click();
    await chooseLevel('b1');
    courseControl().setValue('c-a2');
    await fixture.whenStable();
    save();

    const profile = backend.expectOne({ method: 'PUT', url: '/api/teacher/students/s-1' });
    expect(profile.request.body).toEqual({
      displayName: 'Мария',
      email: null,
      phone: null,
      note: '5 класс',
      defaultTopic: 'Физика',
      color: 'BLUE',
      version: 2,
    });
    profile.flush({ ...MARIA, email: null, defaultTopic: 'Физика', color: 'BLUE', version: 3 });
    const tags = backend.expectOne({ method: 'PUT', url: '/api/teacher/students/s-1/tags' });
    expect(tags.request.body).toEqual({ level: 'b1' });
    const written = {
      ...MARIA,
      email: null,
      defaultTopic: 'Физика',
      color: 'BLUE' as const,
      tags: { level: 'b1' },
      version: 4,
    };
    tags.flush(written);
    const course = backend.expectOne({
      method: 'PUT',
      url: '/api/teacher/textbooks/students/s-1/course',
    });
    expect(course.request.body).toEqual({ courseId: 'c-a2' });
    course.flush(null, { status: 204, statusText: 'No Content' });

    expect(courses).toEqual(['c-a2']);
    expect(saved).toEqual([written]);
    fixture.componentRef.setInput('student', written);
    fixture.componentRef.setInput('courseId', 'c-a2');
    await fixture.whenStable();
    expect(saveRow()).toBeNull();
  });

  it('writes only what changed', async () => {
    await render();
    const saved: Student[] = [];
    fixture.componentInstance.saved.subscribe((student) => saved.push(student));
    courseControl().setValue('c-a2');
    await fixture.whenStable();
    save();

    backend
      .expectOne('/api/teacher/textbooks/students/s-1/course')
      .flush(null, { status: 204, statusText: 'No Content' });
    backend.expectNone('/api/teacher/students/s-1');
    backend.expectNone('/api/teacher/students/s-1/tags');
    expect(saved).toEqual([MARIA]);
  });

  it('keeps the form with the error when a later write fails, and a retry repeats only the rest', async () => {
    await render();
    const updated: Student[] = [];
    const saved: Student[] = [];
    fixture.componentInstance.updated.subscribe((student) => updated.push(student));
    fixture.componentInstance.saved.subscribe((student) => saved.push(student));

    typeInto(field('profile-phone'), '+7 900');
    await chooseLevel('a1');
    save();
    const written = { ...MARIA, phone: '+7 900', version: 3 };
    backend.expectOne({ method: 'PUT', url: '/api/teacher/students/s-1' }).flush(written);
    backend
      .expectOne('/api/teacher/students/s-1/tags')
      .flush({ status: 500 }, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(updated).toEqual([written]);
    expect(saved).toEqual([]);
    expect(saveRow()?.querySelector('p-message')).not.toBeNull();

    fixture.componentRef.setInput('student', written);
    await fixture.whenStable();
    expect(field('profile-phone').value).toBe('+7 900');
    save();
    backend.expectNone({ method: 'PUT', url: '/api/teacher/students/s-1' });
    const retry = backend.expectOne('/api/teacher/students/s-1/tags');
    expect(retry.request.body).toEqual({ level: 'a1' });
    const done = { ...written, tags: { level: 'a1' }, version: 4 };
    retry.flush(done);
    expect(saved).toEqual([done]);
  });

  it('fills the fields not typed in with the saved student, and the whole form with another one', async () => {
    await render();
    typeInto(field('profile-phone'), '+7 900');
    typeInto(field('profile-topic'), 'Физика');
    fixture.componentRef.setInput('student', {
      ...MARIA,
      phone: '+7 900',
      note: 'новое',
      version: 3,
    });
    await fixture.whenStable();
    expect(field('profile-phone').value).toBe('+7 900');
    expect(requireElement(host, '#profile-note', HTMLTextAreaElement).value).toBe('новое');
    expect(field('profile-topic').value).toBe('Физика');

    fixture.componentRef.setInput('student', aStudent({ id: 's-2', displayName: 'Пётр' }));
    await fixture.whenStable();
    expect(field('profile-name').value).toBe('Пётр');
    expect(field('profile-topic').value).toBe('');
    await flushParts('s-2');
  });

  it('keeps what was typed when only the invitation of the student changed', async () => {
    await render();
    typeInto(field('profile-phone'), '+7 900');
    fixture.componentRef.setInput('student', {
      ...MARIA,
      pendingInvite: { purpose: 'PASSWORD_RESET', expiresAt: '2026-10-02T10:00:00Z' },
    });
    await fixture.whenStable();

    expect(field('profile-phone').value).toBe('+7 900');
  });

  it('shows a backend error under the field and keeps the form', async () => {
    await render();
    typeInto(field('profile-email'), 'bad@example');
    await fixture.whenStable();
    save();

    backend
      .expectOne('/api/teacher/students/s-1')
      .flush(
        { status: 422, code: 'profile.email-invalid' },
        { status: 422, statusText: 'Unprocessable' },
      );
    await fixture.whenStable();

    expect(readableText(host)).toContain('Некорректный адрес электронной почты');
    expect(field('profile-email').value).toBe('bad@example');
  });

  it('does not save an empty name', async () => {
    await render();
    typeInto(field('profile-name'), '');
    await fixture.whenStable();
    save();
    await fixture.whenStable();

    backend.expectNone('/api/teacher/students/s-1');
  });

  it('shows the login read-only and resets the password of an active student', async () => {
    await render();
    const invite = vi.fn();
    fixture.componentInstance.invite.subscribe(invite);

    expect(field('profile-login').value).toBe('maria');
    expect(field('profile-login').readOnly).toBe(true);
    buttonByText(host, 'Сбросить пароль').click();

    expect(invite).toHaveBeenCalledTimes(1);
  });

  it('offers disabling access beside password reset, and restoring access for disabled students', async () => {
    await render();
    const deactivate = vi.fn();
    const reactivate = vi.fn();
    fixture.componentInstance.deactivate.subscribe(deactivate);
    fixture.componentInstance.reactivate.subscribe(reactivate);
    const reset = buttonByText(host, 'Сбросить пароль');
    const disable = buttonByText(host, 'Отключить доступ');
    expect(disable.closest('.tb-form-actions')).toBe(reset.closest('.tb-form-actions'));
    disable.click();
    expect(deactivate).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('student', { ...MARIA, status: 'DEACTIVATED' });
    await fixture.whenStable();
    buttonByText(host, 'Вернуть доступ').click();
    expect(reactivate).toHaveBeenCalledTimes(1);
  });

  it('tells until when the invitation of an invited student works', async () => {
    await render(
      aStudent({
        id: 's-1',
        status: 'INVITED',
        login: null,
        pendingInvite: { purpose: 'ACTIVATION', expiresAt: '2026-10-01T10:00:00Z' },
      }),
    );

    expect(field('profile-login').value).toBe('Ещё не выбран');
    expect(readableText(host)).toContain('Ссылка-приглашение действует до чт, 1 окт., ');
    expect(buttonByText(host, 'Новое приглашение')).toBeTruthy();
  });

  it('tells until when the link of a new password works', async () => {
    await render(
      aStudent({
        id: 's-1',
        pendingInvite: { purpose: 'PASSWORD_RESET', expiresAt: '2026-10-02T10:00:00Z' },
      }),
    );

    expect(readableText(host)).toContain('Ссылка для нового пароля действует до пт, 2 окт., ');
  });

  it('has neither the video meeting nor a link nor a new course for a deactivated student', async () => {
    await render(aStudent({ id: 's-1', status: 'DEACTIVATED' }));

    expect(readableText(host)).not.toContain('Видеовстреча');
    expect(courseControl().disabled).toBe(true);
    expect(readableText(host)).toContain('Доступ отключён');
    expect(() => buttonByText(host, 'Сбросить пароль')).toThrow();
  });
});
