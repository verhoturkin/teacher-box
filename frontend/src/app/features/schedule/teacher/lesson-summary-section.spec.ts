import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Snackbar } from '@core/snackbar/snackbar';
import { bodyText, requireElement, typeInto } from '@testing/dom';
import { scheduledLesson } from '@testing/schedule-fixtures';
import { testProviders } from '@testing/setup';
import { ScheduledLesson } from '../data-access/schedule.models';
import { LessonSummarySection } from './lesson-summary-section';

const SUMMARY = '/api/teacher/schedule/lessons/l-1/summary';

describe('LessonSummarySection', () => {
  let fixture: ComponentFixture<LessonSummarySection>;
  let backend: HttpTestingController;
  let saved: ScheduledLesson[];
  let failure: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [LessonSummarySection], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    failure = vi.spyOn(TestBed.inject(Snackbar), 'error');
  });

  afterEach(() => {
    vi.useRealTimers();
    backend.verify();
    fixture.destroy();
  });

  async function open(lesson: ScheduledLesson): Promise<void> {
    fixture = TestBed.createComponent(LessonSummarySection);
    saved = [];
    fixture.componentInstance.saved.subscribe((result) => saved.push(result));
    fixture.componentRef.setInput('lesson', lesson);
    await fixture.whenStable();
  }

  function field(selector: string): HTMLTextAreaElement {
    return requireElement(document.body, selector, HTMLTextAreaElement);
  }

  async function type(selector: string, value: string): Promise<void> {
    typeInto(field(selector), value);
    await fixture.whenStable();
  }

  /** Picks «По плану» or «Не всё по плану» (the whole label: one is a part of the other). */
  async function mode(label: string): Promise<void> {
    const option = Array.from(document.body.querySelectorAll<HTMLElement>('p-togglebutton')).find(
      (candidate) => candidate.textContent.trim() === label,
    );
    if (option === undefined) {
      throw new Error(`Mode "${label}" not found`);
    }
    option.click();
    await fixture.whenStable();
  }

  /** The picked button of «По плану | Не всё по плану». */
  const pressedMode = (): string =>
    document.body.querySelector('.tb-lesson-summary .p-togglebutton-checked')?.textContent.trim() ??
    '';

  it('is one card «Что прошли» with an empty field, no sending and no next-lesson topic', async () => {
    await open(scheduledLesson({ topic: 'Past Simple' }));

    expect(field('#lesson-summary-text').value).toBe('');
    expect(bodyText()).toContain('Что прошли');
    expect(bodyText()).toContain('Видно ученикам этого занятия');
    expect(bodyText()).not.toContain('Тема следующего занятия');
    expect(bodyText()).not.toContain('Отправить');
    expect(bodyText()).not.toContain('Сохранить');
    expect(document.body.querySelector('p-selectbutton')).toBeNull();
  });

  it('draws the field as a standard field: label, textarea, hint', async () => {
    await open(scheduledLesson());

    const box = field('#lesson-summary-text').closest('.tb-field');
    expect(box?.querySelector(':scope > label')?.textContent).toBe('Запись для учеников');
    expect(box?.querySelector(':scope > small.tb-hint')?.textContent).toContain('Видно ученикам');
  });

  it('shows the saved summary and writes nothing on its own', async () => {
    await open(scheduledLesson({ topic: 'Тема', summary: 'Было' }));

    expect(field('#lesson-summary-text').value).toBe('Было');
    fixture.destroy();
    backend.expectNone(SUMMARY);
  });

  it('saves the text a moment after the teacher stops typing', async () => {
    await open(scheduledLesson());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await type('#lesson-summary-text', ' Past ');
    await type('#lesson-summary-text', ' Past Simple ');
    backend.expectNone(SUMMARY);

    vi.advanceTimersByTime(1500);
    const request = backend.expectOne(SUMMARY);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ summary: 'Past Simple' });
    const updated = scheduledLesson({ summary: 'Past Simple' });
    request.flush(updated);
    await fixture.whenStable();

    expect(saved).toEqual([updated]);
    expect(bodyText()).toMatch(/сохранено · \d\d:\d\d/);
  });

  it('saves what is left at once when the card closes, an emptied field as nothing', async () => {
    await open(scheduledLesson({ summary: 'Было' }));
    await type('#lesson-summary-text', '  ');

    fixture.destroy();
    const request = backend.expectOne(SUMMARY);
    expect(request.request.body).toEqual({ summary: null });
    request.flush(scheduledLesson());
    expect(saved).toEqual([]);
  });

  it('tells a failed save and keeps the text', async () => {
    await open(scheduledLesson());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await type('#lesson-summary-text', 'Текст');

    vi.advanceTimersByTime(1500);
    backend.expectOne(SUMMARY).flush({}, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(failure).toHaveBeenCalledWith('Не удалось сохранить итоги');
    expect(field('#lesson-summary-text').value).toBe('Текст');
    expect(saved).toEqual([]);
  });

  it('has no field for private notes', async () => {
    await open(
      scheduledLesson({
        notes: [{ studentId: 's-1', note: 'Старое', updatedAt: '2026-10-01T00:00:00Z' }],
      }),
    );

    expect(bodyText()).not.toContain('Заметка для себя');
    expect(bodyText()).not.toContain('Старое');
  });

  describe('with a plan on the lesson', () => {
    it('starts at «По плану» without the field', async () => {
      await open(scheduledLesson({ topic: 'Past Simple', planId: 'p-1' }));

      expect(pressedMode()).toBe('По плану');
      expect(document.body.querySelector('#lesson-summary-text')).toBeNull();
    });

    it('opens an empty field for the deviations at «Не всё по плану»', async () => {
      await open(scheduledLesson({ topic: 'Past Simple', planId: 'p-1' }));

      await mode('Не всё по плану');
      expect(field('#lesson-summary-text').value).toBe('');
      expect(field('#lesson-summary-text').labels[0]?.textContent).toBe('Что прошло не по плану');
      expect(bodyText()).toContain('Ученики увидят «Прошли по плану» и эти отличия');
      await type('#lesson-summary-text', 'Не успели упр. 5');
      fixture.destroy();
      expect(backend.expectOne(SUMMARY).request.body).toEqual({ summary: 'Не успели упр. 5' });
    });

    it('shows the saved deviations; «По плану» takes them off at once', async () => {
      await open(scheduledLesson({ planId: 'p-1', summary: 'Добавили диктант' }));

      expect(pressedMode()).toBe('Не всё по плану');
      expect(field('#lesson-summary-text').value).toBe('Добавили диктант');
      await mode('По плану');
      expect(document.body.querySelector('#lesson-summary-text')).toBeNull();
      expect(backend.expectOne(SUMMARY).request.body).toEqual({ summary: null });
    });
  });
});
