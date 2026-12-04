import { Router } from '@angular/router';
import { Snackbar } from '@core/snackbar/snackbar';
import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { buttonByText, hostElement, readableText } from '@testing/dom';
import { reviewQueueItem } from '@testing/homework-fixtures';
import { changeRequest, groupLesson, scheduledLesson } from '@testing/schedule-fixtures';
import { phoneScreen, testProviders } from '@testing/setup';
import { CHECKLIST_DISMISSED_KEY, SetupProgress, TodoQueue } from './todo-queue';

describe('TodoQueue', () => {
  let fixture: ComponentFixture<TodoQueue>;
  let backend: HttpTestingController;

  const done: SetupProgress = {
    hasStudents: true,
    messengerConfigured: true,
    hasLessons: true,
  };

  async function render(
    progress: SetupProgress,
    sources: {
      lessons?: unknown[];
      requests?: unknown[];
      reviews?: unknown[];
    } = {},
    phone = false,
    aiEnabled = true,
  ): Promise<void> {
    TestBed.configureTestingModule({
      imports: [TodoQueue],
      providers: testProviders(phone ? [phoneScreen()] : []),
    });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TodoQueue);
    fixture.componentRef.setInput('progress', progress);
    fixture.detectChanges();
    backend.expectOne('/api/teacher/ai/status').flush({ enabled: aiEnabled });
    backend.expectOne('/api/teacher/schedule/unmarked').flush(sources.lessons ?? []);
    backend.expectOne('/api/teacher/schedule/requests').flush(sources.requests ?? []);
    backend.expectOne('/api/teacher/homework/review-queue').flush(sources.reviews ?? []);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function text(): string {
    return readableText(hostElement(fixture));
  }

  afterEach(() => {
    fixture.destroy();
    backend.verify();
    localStorage.clear();
  });

  /** The cards of the queue: the title (with its badge) and the rows. */
  function cards(): { title: string; badge: string; rows: string[] }[] {
    return Array.from(hostElement(fixture).querySelectorAll('p-card'), (card) => ({
      title: readableText(card.querySelector<HTMLElement>('.p-card-title') ?? card),
      badge: card.querySelector('.tb-queue__count')?.getAttribute('aria-label') ?? '',
      rows: Array.from(card.querySelectorAll<HTMLElement>('li'), (row) => readableText(row)),
    }));
  }

  it('says nothing until the sources are known', () => {
    TestBed.configureTestingModule({ imports: [TodoQueue], providers: testProviders() });
    backend = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TodoQueue);
    fixture.componentRef.setInput('progress', done);
    fixture.detectChanges();

    expect(text()).not.toContain('Срочных дел нет');
    backend.match(() => true);
  });

  it('shows one compact empty state when both cards are empty', async () => {
    await render(done);

    expect(text()).toContain('Срочных дел нет');
    expect(hostElement(fixture).querySelectorAll('p-card')).toHaveLength(1);
    expect(hostElement(fixture).querySelector('.tb-queue__count')).toBeNull();
  });

  it('splits the work into lessons to mark and work to review, each with its action', async () => {
    await render(done, {
      lessons: [scheduledLesson(), groupLesson()],
      requests: [changeRequest({ studentName: 'Мария', guardianId: 'g-1', guardianName: 'Ольга' })],
      reviews: [reviewQueueItem({ title: 'Дроби', studentName: 'Анна' })],
    });

    const [lessons, reviews, ...rest] = cards();
    expect(rest).toEqual([]);
    expect(lessons?.title).toContain('Отметить занятия');
    expect(lessons?.badge).toBe('Отметить занятия: 3');
    // the lessons, then the change requests under them: schedule work too
    expect(lessons?.rows).toHaveLength(3);
    expect(lessons?.rows[0]).toContain('Иван Петров');
    expect(lessons?.rows[1]).toContain('Группа «ОГЭ»');
    expect(lessons?.rows[2]).toContain('Мария · от родителя (Ольга)');
    expect(reviews?.title).toContain('Проверить работы');
    expect(reviews?.badge).toBe('Проверить работы: 1');
    expect(reviews?.rows).toEqual([expect.stringContaining('Анна · Дроби')]);
    const host = hostElement(fixture);
    expect(buttonByText(host, 'Проведено')).toBeTruthy();
    const links = Array.from(host.querySelectorAll('a'), (a) => a.getAttribute('href'));
    expect(links).toEqual(['/teacher/schedule', '/teacher/homework/review']);
    // the pair «Проведено | Пропуск» goes under the text of a narrow card (shared list rule, design-system §10);
    // a single button or link stays beside it
    const trails = Array.from(host.querySelectorAll('.tb-queue > li > .tb-list__trail'));
    expect(trails.map((trail) => trail.classList.contains('tb-list__trail--inline'))).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(text()).not.toContain('Срочных дел нет');
  });

  it('hides a card with nothing to do', async () => {
    await render(done, { reviews: [reviewQueueItem({ title: 'Дроби' })] });

    expect(cards().map((card) => card.badge)).toEqual(['Проверить работы: 1']);
    expect(text()).not.toContain('Отметить занятия');
    expect(text()).not.toContain('Срочных дел нет');
  });

  it('puts a change request alone into the lessons card', async () => {
    await render(done, { requests: [changeRequest({ studentName: 'Мария' })] });

    expect(cards().map((card) => card.badge)).toEqual(['Отметить занятия: 1']);
    expect(text()).toContain('Ответить');
  });

  it.each([false, true])(
    'opens and saves group attendance from Today (phone: %s)',
    async (phone) => {
      await render(done, { lessons: [groupLesson()] }, phone);
      const marked = vi.fn();
      fixture.componentInstance.marked.subscribe(marked);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
      const host = hostElement(fixture);
      if (phone) {
        host.querySelector<HTMLButtonElement>('.tb-list__stretched button')?.click();
      } else {
        buttonByText(host, 'Отметить').click();
      }
      fixture.detectChanges();
      await fixture.whenStable();

      expect(navigate).not.toHaveBeenCalled();
      const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(readableText(dialog ?? host)).toContain('Иван');
      buttonByText(dialog ?? host, 'Сохранить').click();
      const request = backend.expectOne('/api/teacher/schedule/lessons/gl-1/attendance');
      expect(request.request.body).toEqual({ marks: { 's-1': 'ATTENDED', 's-2': 'EXCUSED' } });
      request.flush(groupLesson({ status: 'CONDUCTED' }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(marked).toHaveBeenCalledOnce();
      expect(text()).toContain('Срочных дел нет');
    },
  );

  it('marks a lesson in place and tells the page', async () => {
    await render(done, { lessons: [scheduledLesson({ id: 'l-7' })] });
    const marked = vi.fn();
    fixture.componentInstance.marked.subscribe(marked);

    buttonByText(hostElement(fixture), 'Пропуск').click();
    const request = backend.expectOne('/api/teacher/schedule/lessons/l-7/outcome');
    expect(request.request.body).toEqual({ outcome: 'MISSED' });
    request.flush(scheduledLesson({ id: 'l-7', status: 'MISSED' }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(marked).toHaveBeenCalledOnce();
    expect(text()).toContain('Срочных дел нет');
  });

  it('offers to take the mark back and puts the lesson into the queue again', async () => {
    await render(done, { lessons: [scheduledLesson({ id: 'l-7' })] });
    const undoable = vi.spyOn(TestBed.inject(Snackbar), 'undoable');
    const marked = vi.fn();
    fixture.componentInstance.marked.subscribe(marked);

    buttonByText(hostElement(fixture), 'Пропуск').click();
    backend
      .expectOne('/api/teacher/schedule/lessons/l-7/outcome')
      .flush(scheduledLesson({ id: 'l-7', status: 'MISSED' }));
    expect(undoable).toHaveBeenCalledWith('Отмечено: пропуск', expect.any(Function));

    undoable.mock.calls[0]?.[1]();
    backend
      .expectOne({ method: 'DELETE', url: '/api/teacher/schedule/lessons/l-7/outcome' })
      .flush(scheduledLesson({ id: 'l-7' }));
    backend.expectOne('/api/teacher/schedule/unmarked').flush([scheduledLesson({ id: 'l-7' })]);
    backend.expectOne('/api/teacher/schedule/requests').flush([]);
    backend.expectOne('/api/teacher/homework/review-queue').flush([]);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(marked).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Пропуск');
  });

  it('counts what does not fit', async () => {
    const lessons = Array.from({ length: 7 }, (_, index) =>
      scheduledLesson({ id: `l-${String(index)}` }),
    );
    await render(done, { lessons });

    expect(hostElement(fixture).querySelectorAll('li')).toHaveLength(5);
    expect(text()).toContain('Ещё 2');
    expect(cards()[0]?.badge).toBe('Отметить занятия: 7');
  });

  it('shows the first-run steps left with progress, until hidden', async () => {
    await render({ ...done, messengerConfigured: false, hasLessons: false }, {}, false, false);

    const content = text();
    expect(content).toContain('С чего начать');
    expect(content).toContain('Сделано 1 из 4');
    expect(content).toContain('Подключите мессенджер');
    expect(content).toContain('Подключите ИИ-помощника');
    expect(content).not.toContain('стоимость занятия');
    expect(content).toContain('Запланируйте первое занятие');
    expect(content).toContain('Добавьте ученика');
    expect(hostElement(fixture).querySelectorAll('.tb-queue__step--done').length).toBe(1);
    expect(content).not.toContain('Срочных дел нет');

    buttonByText(hostElement(fixture), 'Скрыть').click();
    fixture.detectChanges();

    expect(text()).not.toContain('С чего начать');
    expect(localStorage.getItem(CHECKLIST_DISMISSED_KEY)).not.toBeNull();
  });

  it('does not repeat the AI step once an assistant is connected', async () => {
    await render({ ...done, hasLessons: false });

    expect(text()).toContain('Сделано 3 из 4');
    expect(hostElement(fixture).querySelectorAll('.tb-queue__step--done').length).toBe(3);
  });

  it('keeps the steps hidden while something is unknown', async () => {
    await render({ ...done, messengerConfigured: null, hasLessons: false });

    expect(text()).not.toContain('С чего начать');
  });

  describe('on a phone', () => {
    it('keeps rows to one line with a chevron instead of the buttons', async () => {
      await render(
        done,
        { lessons: [scheduledLesson()], reviews: [reviewQueueItem({ title: 'Дроби' })] },
        true,
      );

      const host = hostElement(fixture);
      expect(host.querySelectorAll('.tb-list__stretched')).toHaveLength(2);
      expect(readableText(host)).not.toContain('Проведено');
      expect(host.querySelector('a')).toBeNull();
    });

    it('opens a sheet for a lesson and marks it from there', async () => {
      await render(done, { lessons: [scheduledLesson({ id: 'l-3' })] }, true);

      hostElement(fixture).querySelector<HTMLElement>('.tb-list__stretched button')?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const sheet = document.querySelector('.tb-sheet');
      expect(sheet).not.toBeNull();
      const held = Array.from(sheet?.querySelectorAll('button') ?? []).find((b) =>
        b.textContent.includes('Проведено'),
      );
      held?.click();

      const request = backend.expectOne('/api/teacher/schedule/lessons/l-3/outcome');
      expect(request.request.body).toEqual({ outcome: 'CONDUCTED' });
      request.flush(scheduledLesson({ id: 'l-3', status: 'CONDUCTED' }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(text()).toContain('Срочных дел нет');
    });

    it('goes to the page of a row with one action', async () => {
      await render(done, { reviews: [reviewQueueItem({ title: 'Дроби' })] }, true);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      hostElement(fixture).querySelector<HTMLElement>('.tb-list__stretched button')?.click();

      expect(navigate).toHaveBeenCalledWith(['/teacher/homework/review'], {
        queryParams: undefined,
      });
    });
  });
});
