import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { aTag } from '@testing/identity-fixtures';
import { hostElement, readableText } from '@testing/dom';
import { testProviders } from '@testing/setup';
import { StudentTagsFields, sameTags, savedTags } from './student-tags-fields';

const LEVEL = aTag({
  id: 'level',
  name: 'Уровень английского',
  values: [
    { id: 'a1', label: 'A1' },
    { id: 'b1', label: 'B1' },
  ],
});
const FORMAT = aTag({
  id: 'format',
  name: 'Формат',
  useInAi: false,
  values: [{ id: 'online', label: 'Онлайн' }],
});

describe('StudentTagsFields', () => {
  let fixture: ComponentFixture<StudentTagsFields>;
  let backend: HttpTestingController;
  let host: HTMLElement;

  async function create(values: Record<string, string>, tags = [LEVEL, FORMAT]): Promise<void> {
    TestBed.configureTestingModule({ imports: [StudentTagsFields], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentTagsFields);
    fixture.componentRef.setInput('values', values);
    host = hostElement(fixture);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/tags').flush(tags);
    await fixture.whenStable();
  }

  const values = (): Readonly<Record<string, string>> => fixture.componentInstance.values();

  afterEach(() => {
    backend.verify();
  });

  it('offers to create tags when there are none', async () => {
    await create({}, []);
    expect(host.textContent).toContain('Тегов пока нет');
    const link = host.querySelector<HTMLAnchorElement>('tb-empty-state a');
    expect(link?.textContent).toContain('Создать теги');
    expect(link?.getAttribute('href')).toBe('/teacher/settings/students');
  });

  it('shows a row per tag, the AI ones marked, and what the AI will see', async () => {
    await create({ level: 'b1' });

    const rows = Array.from(host.querySelectorAll('li.tb-tile'));
    expect(rows.map((row) => readableText(row))).toEqual([
      expect.stringContaining('Уровень английского Учитывает ИИ'),
      expect.stringContaining('Формат Только для фильтра в списке'),
    ]);
    expect(rows[0]?.querySelector('.tb-i-auto_awesome')).not.toBeNull();
    expect(rows[1]?.querySelector('.tb-i-sell')).not.toBeNull();
    expect(host.textContent).toContain('Что увидит ИИ');
    expect(host.textContent).not.toContain('Сохраняется сразу');
    expect(host.querySelector('.tb-student-tags__chip')?.textContent).toContain(
      'Уровень английского: B1',
    );
    expect(host.querySelector('a[href="/teacher/settings/students"]')).not.toBeNull();
  });

  it('says so when the AI gets nothing from the student', async () => {
    await create({});
    expect(host.textContent).toContain('ни один тег, который учитывает ИИ');
  });

  it('puts a choice into the values without saving it', async () => {
    await create({ format: 'online' });

    fixture.componentInstance.choose(LEVEL, 'a1');
    await fixture.whenStable();
    expect(values()).toEqual({ format: 'online', level: 'a1' });
    expect(host.querySelector('.tb-student-tags__chip')?.textContent).toContain('A1');

    fixture.componentInstance.choose(FORMAT, null);
    expect(values()).toEqual({ level: 'a1' });
  });

  it('takes the typed text of a free-text tag, a blank one clears it', async () => {
    const hobby = aTag({ id: 'hobby', name: 'Интересы', kind: 'TEXT', values: [] });
    const note = aTag({ id: 'note', name: 'Заметка', kind: 'TEXT', values: [], useInAi: false });
    await create({ hobby: 'футбол' }, [hobby, note]);

    expect(readableText(host)).toContain('Заметка Заметка для вас');
    expect(host.querySelector('.tb-student-tags__chip')?.textContent).toContain('Интересы: футбол');
    const field = host.querySelector<HTMLTextAreaElement>('#tag-text-hobby');
    if (field === null) {
      throw new Error('no text field');
    }
    expect(field.value).toBe('футбол');
    expect(field.maxLength).toBe(120);
    expect(field.closest('.tb-field')?.querySelector('label')?.textContent).toBe('Текст');

    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    field.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);

    field.value = '  футбол, Minecraft ';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(values()).toEqual({ hobby: '  футбол, Minecraft ' });
    expect(host.querySelector('.tb-student-tags__chip')?.textContent).toContain(
      'Интересы: футбол, Minecraft',
    );

    field.value = ' ';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(host.querySelector('.tb-student-tags__chip')).toBeNull();
    field.value = '';
    field.dispatchEvent(new Event('input'));
    expect(values()).toEqual({});
  });
});

describe('savedTags and sameTags', () => {
  it('trim the texts and drop the blank ones', () => {
    expect(savedTags({ a: ' x ', b: '  ', c: 'y' })).toEqual({ a: 'x', c: 'y' });
    expect(sameTags({ a: ' x ', b: ' ' }, { a: 'x' })).toBe(true);
    expect(sameTags({ a: 'x' }, { a: 'y' })).toBe(false);
    expect(sameTags({ a: 'x' }, { a: 'x', b: 'y' })).toBe(false);
  });
});
