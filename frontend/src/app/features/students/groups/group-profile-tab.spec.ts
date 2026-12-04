import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { buttonByText, hostElement, readableText, requireElement, typeInto } from '@testing/dom';
import { aGroup } from '@testing/identity-fixtures';
import { aCourse } from '@testing/textbooks-fixtures';
import { UnsavedChanges } from '@core/routing/unsaved-changes';
import { CourseField } from '@features/textbooks/parts';
import { testProviders } from '@testing/setup';
import { StudentGroup } from '@features/identity/parts';
import { CardSave, CardSaveActions } from '../card-save';
import { GroupProfileTab } from './group-profile-tab';

const OGE = aGroup({
  id: 'g',
  name: 'ОГЭ',
  defaultTopic: 'Дроби',
  color: 'GREEN',
  members: [{ id: 'm', displayName: 'Мария', status: 'ACTIVE' }],
  version: 2,
});

describe('GroupProfileTab', () => {
  let fixture: ComponentFixture<GroupProfileTab>;
  let backend: HttpTestingController;
  let host: HTMLElement;
  /** «Отмена» · «Сохранить» of the card's tab row, bound to the tab through `CardSave`. */
  let actions: ComponentFixture<CardSaveActions>;

  async function render(group: StudentGroup = OGE): Promise<void> {
    TestBed.configureTestingModule({
      imports: [GroupProfileTab, CardSaveActions],
      providers: testProviders(CardSave),
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(GroupProfileTab);
    fixture.componentRef.setInput('group', group);
    fixture.componentRef.setInput('courses', [aCourse({ id: 'c-a2', name: 'A2' })]);
    host = hostElement(fixture);
    actions = TestBed.createComponent(CardSaveActions);
    await fixture.whenStable();
    await flushParts();
  }

  /** The price card and the room panel read their own data: their specs check them. */
  async function flushParts(): Promise<void> {
    backend.match('/api/teacher/billing/groups').forEach((request) => {
      request.flush({ currency: 'RUB', prices: [{ groupId: 'g', lessonPrice: 80_000 }] });
    });
    for (const request of backend.match((request) => request.url.includes('/meetings/'))) {
      request.flush(request.request.url.endsWith('/calls') ? { status: 'OFF', rooms: [] } : []);
    }
    await fixture.whenStable();
  }

  afterEach(() => {
    actions.destroy();
    fixture.destroy();
    backend.verify();
  });

  function field(id: string): HTMLInputElement {
    return requireElement(host, `#${id}`, HTMLInputElement);
  }

  /** The pair in the tab row, or `null` while it is hidden (no changes). */
  function saveRow(): HTMLElement | null {
    actions.detectChanges();
    const row = hostElement(actions);
    return row.querySelector('p-button') === null ? null : row;
  }

  function save(): void {
    buttonByText(saveRow() ?? host, 'Сохранить').click();
  }

  function courseControl(): FormControl<string | null> {
    return fixture.debugElement
      .query(By.directive(CourseField))
      .injector.get(CourseField)
      .control();
  }

  it('lays the profile out as cards: data with the course, price of each member, video meeting', async () => {
    await render();
    const titles = Array.from(host.querySelectorAll('.p-card-title')).map((title) =>
      title.textContent.trim(),
    );

    expect(titles).toEqual(['Группа', 'Занятия', 'Цена занятия', 'Видеовстреча']);
    expect(host.querySelectorAll('.tb-settings-grid')).toHaveLength(1);
    expect(host.querySelector('#course-g')).not.toBeNull();
    expect(field('group-profile-name').value).toBe('ОГЭ');
    expect(field('group-profile-topic').value).toBe('Дроби');
    expect(
      requireElement(host, 'tb-label-color-field .p-select', HTMLElement).textContent,
    ).toContain('Зелёный');
    expect(readableText(host)).toContain('Спишется с каждого');
  });

  it('shows «Отмена» · «Сохранить» only while the form differs; «Отмена» brings the saved values back', async () => {
    await render();
    const unsaved = TestBed.inject(UnsavedChanges);
    expect(saveRow()).toBeNull();

    typeInto(field('group-profile-topic'), 'Степени');
    courseControl().setValue('c-a2');
    await fixture.whenStable();
    expect(saveRow()).not.toBeNull();
    expect(unsaved.dirty()).toBe(true);

    buttonByText(saveRow() ?? host, 'Отмена').click();
    await fixture.whenStable();
    expect(field('group-profile-topic').value).toBe('Дроби');
    expect(courseControl().value).toBeNull();
    expect(saveRow()).toBeNull();
    expect(unsaved.dirty()).toBe(false);
  });

  it('writes the group, then the course; a failed course keeps the form and a retry writes only it', async () => {
    await render();
    const saved: StudentGroup[] = [];
    const courses: (string | null)[] = [];
    fixture.componentInstance.saved.subscribe((group) => saved.push(group));
    fixture.componentInstance.courseChanged.subscribe((id) => courses.push(id));
    typeInto(field('group-profile-topic'), 'Степени');
    courseControl().setValue('c-a2');
    await fixture.whenStable();
    save();

    const written = { ...OGE, defaultTopic: 'Степени', version: 3 };
    backend.expectOne({ method: 'PUT', url: '/api/teacher/groups/g' }).flush(written);
    backend
      .expectOne('/api/teacher/textbooks/groups/g/course')
      .flush(null, { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    expect(saved).toEqual([written]);
    expect(host.querySelector('p-message')).not.toBeNull();

    fixture.componentRef.setInput('group', written);
    await fixture.whenStable();
    save();
    backend.expectNone('/api/teacher/groups/g');
    backend
      .expectOne('/api/teacher/textbooks/groups/g/course')
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(courses).toEqual(['c-a2']);
    fixture.componentRef.setInput('courseId', 'c-a2');
    await fixture.whenStable();
    expect(saveRow()).toBeNull();
  });

  it('saves the fields in place with the members and the version of the group', async () => {
    await render();
    const saved: StudentGroup[] = [];
    fixture.componentInstance.saved.subscribe((group) => saved.push(group));

    typeInto(field('group-profile-name'), ' ОГЭ 9 класс ');
    typeInto(field('group-profile-topic'), ' ');
    await fixture.whenStable();
    save();

    const request = backend.expectOne({ method: 'PUT', url: '/api/teacher/groups/g' });
    expect(request.request.body).toEqual({
      name: 'ОГЭ 9 класс',
      memberIds: ['m'],
      defaultTopic: null,
      color: 'GREEN',
      version: 2,
    });
    const response = { ...OGE, name: 'ОГЭ 9 класс', defaultTopic: null, version: 3 };
    request.flush(response);
    await fixture.whenStable();
    await flushParts();

    expect(saved).toEqual([response]);
  });

  it('fills the fields not typed in with a newer version, and the whole form with another group', async () => {
    await render();
    typeInto(field('group-profile-topic'), 'Степени');
    fixture.componentRef.setInput('group', {
      ...OGE,
      name: 'ОГЭ-9',
      defaultTopic: 'Корни',
      version: 3,
    });
    await fixture.whenStable();
    expect(field('group-profile-name').value).toBe('ОГЭ-9');
    expect(field('group-profile-topic').value).toBe('Степени');

    fixture.componentRef.setInput('group', aGroup({ id: 'g2', name: 'ЕГЭ' }));
    await fixture.whenStable();
    expect(field('group-profile-topic').value).toBe('');
    await flushParts();
  });

  it('shows why it was not saved and keeps the form', async () => {
    await render();
    typeInto(field('group-profile-topic'), 'Степени');
    await fixture.whenStable();
    save();

    backend
      .expectOne('/api/teacher/groups/g')
      .flush({ status: 500 }, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(readableText(host)).toContain('Не удалось сохранить');
    expect(field('group-profile-topic').value).toBe('Степени');
  });

  it('does not save an empty name', async () => {
    await render();
    typeInto(field('group-profile-name'), '');
    await fixture.whenStable();
    save();

    backend.expectNone('/api/teacher/groups/g');
  });

  it('has no video meeting and no new course for an archived group', async () => {
    await render({ ...OGE, archivedAt: '2026-09-02T10:00:00Z' });

    expect(readableText(host)).not.toContain('Видеовстреча');
    expect(courseControl().disabled).toBe(true);
  });
});
