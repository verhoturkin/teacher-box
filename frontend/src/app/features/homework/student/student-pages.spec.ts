import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { FileOpener } from '@shared/files/file-opener';
import { FileSaver } from '@shared/files/file-saver';
import { boundTextbook, myTask, taskDetails } from '@testing/homework-fixtures';
import { buttonByText, hostElement, readableText, requireElement } from '@testing/dom';
import { TaskDetails } from '../data-access/homework.models';
import { MyHomeworkPage } from './my-homework-page';
import { MyTaskPage } from './my-task-page';
import { screenWidth, testProviders } from '@testing/setup';
import { aMyBoard } from '@testing/boards-fixtures';

function configure(): { backend: HttpTestingController; saved: string[] } {
  TestBed.configureTestingModule({
    providers: testProviders(),
  });
  const saved: string[] = [];
  vi.spyOn(TestBed.inject(FileSaver), 'save').mockImplementation((_blob, filename) => {
    saved.push(filename);
  });
  vi.spyOn(TestBed.inject(MessageService), 'add');
  return { backend: TestBed.inject(HttpTestingController), saved };
}

describe('MyHomeworkPage', () => {
  it('groups the tasks: returned with the comment, to do by the deadline, handed in', async () => {
    vi.setSystemTime(new Date('2026-09-10T09:00:00Z'));
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush([
      myTask({ taskId: 't-1', title: 'Принятое', status: 'ACCEPTED', grade: '5' }),
      myTask({ taskId: 't-2', title: 'Позже', dueAt: '2026-09-14T15:00:00Z' }),
      myTask({ taskId: 't-3', title: 'Сегодня', dueAt: '2026-09-10T15:00:00Z' }),
      myTask({ taskId: 't-4', title: 'Без срока', dueAt: null }),
      myTask({ taskId: 't-5', title: 'Просрочено', dueAt: '2026-09-08T15:00:00Z', overdue: true }),
      myTask({ taskId: 't-6', title: 'Завтра', dueAt: '2026-09-11T15:00:00Z' }),
      myTask({
        taskId: 't-7',
        title: 'Вернули',
        status: 'RETURNED',
        teacherComment: 'Добавь упражнение 3',
      }),
      myTask({ taskId: 't-8', title: 'Сданное', status: 'SUBMITTED' }),
    ]);
    await fixture.whenStable();

    const host = hostElement(fixture);
    expect(Array.from(host.querySelectorAll('h2')).map((h) => readableText(h))).toEqual([
      'Вернули на доработку',
      'Сделать',
      'Сдано',
    ]);
    const lists = Array.from(host.querySelectorAll('.tb-list')).map((list) =>
      Array.from(list.querySelectorAll(':scope > li')).map((row) => readableText(row)),
    );
    expect(lists[0]).toHaveLength(1);
    expect(lists[0]?.[0]).toContain('Вернули Добавь упражнение 3');
    expect(lists[1]?.map((row) => row.split(' ')[0])).toEqual([
      'Просрочено',
      'Сегодня',
      'Завтра',
      'Позже',
      'Без',
    ]);
    expect(lists[1]?.[0]).toContain('просрочено на 2 дня');
    expect(lists[1]?.[1]).toContain('сегодня');
    expect(lists[1]?.[2]).toContain('остался 1 день');
    expect(lists[1]?.[3]).toContain('осталось 4 дня');
    expect(lists[1]?.[4]).toContain('Без срока');
    expect(lists[2]).toHaveLength(2);
    expect(host.querySelector('a[href="/cabinet/homework/t-7"]')).not.toBeNull();
    expect(host.querySelector('.tb-hw__nearest')).toBeNull();
    vi.useRealTimers();
  });

  it('keeps a tile to its title and line: the materials on the «Ближайшее» card, no tag on a task to do', async () => {
    TestBed.configureTestingModule({ providers: testProviders(screenWidth(400)) });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend
      .expectOne('/api/me/homework')
      .flush([myTask({ textbooks: 1, questions: 10, board: true }), myTask({ taskId: 't-2' })]);
    await fixture.whenStable();

    const host = hostElement(fixture);
    const card = requireElement(host, '.tb-hw__nearest', HTMLElement);
    expect(card.querySelectorAll('.tb-hw__material')).toHaveLength(3);
    expect(card.querySelector('[aria-label="Вопросы: 10"]')).not.toBeNull();
    expect(card.querySelector('[aria-label="Доска"]')).not.toBeNull();
    const rows = host.querySelectorAll('.tb-list > li');
    expect(rows[0]?.querySelectorAll('.tb-hw__material')).toHaveLength(0);
    expect(rows[0]?.querySelector('tb-task-status')).toBeNull();
    expect(rows[0]?.querySelector('.tb-hw__title')).not.toBeNull();
  });

  it('hides the empty groups and the drafts-free list shows only what exists', async () => {
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush([myTask({ status: 'ACCEPTED', grade: '5' })]);
    await fixture.whenStable();

    const host = hostElement(fixture);
    expect(Array.from(host.querySelectorAll('h2')).map((h) => readableText(h))).toEqual(['Сдано']);
    expect(readableText(host)).toContain('Дроби оценка 5 Принято');
  });

  it('leads a phone with «Ближайшее»: the oldest returned task, else the nearest to do', async () => {
    TestBed.configureTestingModule({ providers: testProviders(screenWidth(400)) });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend
      .expectOne('/api/me/homework')
      .flush([
        myTask({ taskId: 't-1', title: 'Позже', dueAt: '2026-09-20T15:00:00Z' }),
        myTask({ taskId: 't-2', title: 'Скорее', dueAt: '2026-09-12T15:00:00Z' }),
      ]);
    await fixture.whenStable();

    const host = hostElement(fixture);
    const card = host.querySelector('.tb-hw__nearest');
    expect(readableText(card ?? host)).toContain('Ближайшее Скорее');
    expect(card?.querySelector('a[href="/cabinet/homework/t-2"]')).not.toBeNull();
  });

  it('puts a returned task first in «Ближайшее»', async () => {
    TestBed.configureTestingModule({ providers: testProviders(screenWidth(400)) });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush([
      myTask({ taskId: 't-1', title: 'Обычное' }),
      myTask({
        taskId: 't-2',
        title: 'Вернули',
        status: 'RETURNED',
        teacherComment: 'Ещё раз',
        reviewedAt: '2026-09-02T10:00:00Z',
      }),
    ]);
    await fixture.whenStable();

    expect(
      readableText(hostElement(fixture).querySelector('.tb-hw__nearest') ?? document.body),
    ).toContain('Ближайшее Вернули Ещё раз');
  });

  it('has no «Ближайшее» card when nothing is left to do', async () => {
    TestBed.configureTestingModule({ providers: testProviders(screenWidth(400)) });
    const backend = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush([myTask({ status: 'SUBMITTED' })]);
    await fixture.whenStable();

    expect(hostElement(fixture).querySelector('.tb-hw__nearest')).toBeNull();
  });

  it('opens the task beside the list and reads the list again after an answer', async () => {
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyHomeworkPage);
    fixture.componentRef.setInput('taskId', 't-1');
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush([myTask({ taskId: 't-1', title: 'Дроби' })]);
    backend.expectOne('/api/me/homework/tasks/t-1').flush(taskDetails({ status: 'ASSIGNED' }));
    await fixture.whenStable();

    const host = hostElement(fixture);
    expect(host.querySelector('tb-my-task-page')).not.toBeNull();
    expect(host.querySelector('li.tb-list__item--current')).not.toBeNull();

    const answer = host.querySelector<HTMLTextAreaElement>('#answer-text');
    if (answer === null) {
      throw new Error('no answer field');
    }
    answer.value = 'Готово';
    answer.dispatchEvent(new Event('input'));
    buttonByText(host, 'Сдать').click();
    backend.expectOne('/api/me/homework/tasks/t-1/submissions').flush(taskDetails());
    backend.expectOne('/api/me/homework').flush([myTask({ taskId: 't-1', status: 'SUBMITTED' })]);
    await fixture.whenStable();

    expect(readableText(host.querySelector('.tb-list') ?? host)).toContain('На проверке');
  });

  it('leads from an accepted task to the next one to do', async () => {
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyHomeworkPage);
    fixture.componentRef.setInput('taskId', 't-1');
    await fixture.whenStable();
    backend
      .expectOne('/api/me/homework')
      .flush([
        myTask({ taskId: 't-1', title: 'Дроби', status: 'ACCEPTED' }),
        myTask({ taskId: 't-2', title: 'Степени' }),
      ]);
    backend.expectOne('/api/me/homework/tasks/t-1').flush(taskDetails({ status: 'ACCEPTED' }));
    await fixture.whenStable();

    expect(hostElement(fixture).querySelector('a[href="/cabinet/homework/t-2"]')).not.toBeNull();
  });

  it('asks to choose a task when none is open', async () => {
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush([myTask()]);
    await fixture.whenStable();

    expect(readableText(hostElement(fixture))).toContain('Выберите задание');
  });

  it('shows a failed load with «Повторить», then the empty state', async () => {
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyHomeworkPage);
    await fixture.whenStable();
    backend.expectOne('/api/me/homework').flush(null, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(readableText(hostElement(fixture))).toContain('Не удалось загрузить задания');
    expect(readableText(hostElement(fixture))).not.toContain('Заданий пока нет');

    buttonByText(hostElement(fixture), 'Повторить').click();
    backend.expectOne('/api/me/homework').flush([]);
    await fixture.whenStable();

    expect(readableText(hostElement(fixture))).toContain('Заданий пока нет');
  });

  it('shows a task that is not found as an error, not an empty page', async () => {
    const { backend } = configure();
    const fixture = TestBed.createComponent(MyTaskPage);
    fixture.componentRef.setInput('taskId', 'nope');
    await fixture.whenStable();
    backend
      .expectOne('/api/me/homework/tasks/nope')
      .flush({ status: 404, code: 'task.not-found' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    expect(readableText(hostElement(fixture))).toContain(
      'Задание Не удалось загрузить задание Задание не найдено Повторить',
    );
  });
});

describe('MyTaskPage', () => {
  async function render(details: TaskDetails) {
    const context = configure();
    const fixture = TestBed.createComponent(MyTaskPage);
    fixture.componentRef.setInput('taskId', 't-1');
    await fixture.whenStable();
    context.backend.expectOne('/api/me/homework/tasks/t-1').flush(details);
    await fixture.whenStable();
    return { ...context, fixture, host: hostElement(fixture) };
  }

  it('plays the videos of the assignment with the transcripts the teacher shows', async () => {
    const task = taskDetails();
    const { host } = await render({
      ...task,
      assignment: {
        ...task.assignment,
        videos: [
          {
            url: 'https://youtu.be/dQw4w9WgXcQ',
            provider: 'YOUTUBE' as const,
            videoId: 'dQw4w9WgXcQ',
            startSeconds: null,
            title: 'Present Simple',
            transcript: '[0:05] We play',
            transcriptShown: true,
          },
        ],
      },
    });

    expect(readableText(host)).toContain('Видео Present Simple');
    expect(host.querySelector('iframe')?.getAttribute('src')).toContain('youtube-nocookie.com');
    expect(readableText(host)).not.toContain('ученик видит расшифровку');
  });

  it('leads to the board the teacher put the task on', async () => {
    const task = taskDetails();
    const { host, backend, fixture } = await render({
      ...task,
      assignment: { ...task.assignment, boardId: 'board-1' },
    });
    backend.expectOne('/api/me/boards').flush([aMyBoard()]);
    await fixture.whenStable();

    expect(host.querySelector('a[href="/cabinet/boards/board-1"]')?.textContent).toContain(
      'Перейти на доску',
    );
  });

  it('downloads the bound pages of a textbook', async () => {
    const details = taskDetails();
    const { host, backend, saved } = await render(
      taskDetails({
        assignment: {
          ...details.assignment,
          textbooks: [
            boundTextbook(),
            boundTextbook({ textbookId: 'tb-2', title: 'Скан', format: 'IMAGE', pages: null }),
          ],
        },
      }),
    );
    expect(readableText(host)).toContain('Учебники');
    expect(readableText(host)).toContain('с. 12-14');

    host.querySelector<HTMLButtonElement>('button[aria-label="Скачать Spotlight 5"]')?.click();
    backend
      .expectOne('/api/me/homework/tasks/t-1/textbooks/tb-1')
      .flush(new Blob(['%PDF'], { type: 'application/pdf' }));
    host.querySelector<HTMLButtonElement>('button[aria-label="Скачать Скан"]')?.click();
    backend
      .expectOne('/api/me/homework/tasks/t-1/textbooks/tb-2')
      .flush(new Blob(['x'], { type: 'image/jpeg' }));
    expect(saved).toEqual(['Spotlight 5 (с. 12-14).pdf', 'Скан.jpg']);

    const open = vi.spyOn(TestBed.inject(FileOpener), 'open').mockImplementation(() => undefined);
    host.querySelector<HTMLButtonElement>('button[aria-label="Открыть Spotlight 5"]')?.click();
    expect(open).toHaveBeenCalledWith(expect.anything(), true, expect.any(Function));
    expect(open.mock.calls[0]?.[2](new Blob([], { type: 'application/pdf' }))).toBe(
      'Spotlight 5 (с. 12-14).pdf',
    );
  });

  it('hands in an answer with files', async () => {
    const { fixture, host, backend } = await render(
      taskDetails({ status: 'ASSIGNED', submissions: [] }),
    );
    expect(readableText(host)).toContain('Сдать до чт, 10 сент., ');
    expect(readableText(host)).toContain('Мой ответ');
    expect(host.querySelector('.tb-markdown strong')?.textContent).toBe('№1-5');

    fixture.componentInstance.text.setValue('  Готово ');
    fixture.componentInstance.files.set([new File(['x'], 'фото.jpg')]);
    await fixture.whenStable();
    buttonByText(host, 'Сдать').click();

    const request = backend.expectOne('/api/me/homework/tasks/t-1/submissions');
    const body: unknown = request.request.body;
    expect(body instanceof FormData ? body.get('text') : null).toBe('Готово');
    expect(body instanceof FormData ? body.getAll('files') : []).toHaveLength(1);
    request.flush(taskDetails());
    await fixture.whenStable();

    expect(fixture.componentInstance.text.value).toBe('');
    expect(fixture.componentInstance.files()).toEqual([]);
    expect(TestBed.inject(MessageService).add).toHaveBeenCalled();
  });

  it('hands in a voice record alone, with the files', async () => {
    const { fixture, host, backend } = await render(
      taskDetails({ status: 'ASSIGNED', submissions: [] }),
    );
    fixture.componentInstance.voice.set(new File(['sound'], 'голос 09-30.webm'));
    await fixture.whenStable();
    buttonByText(host, 'Сдать').click();

    const request = backend.expectOne('/api/me/homework/tasks/t-1/submissions');
    const body: unknown = request.request.body;
    const files = body instanceof FormData ? body.getAll('files') : [];
    expect(files.map((file) => (file instanceof File ? file.name : ''))).toEqual([
      'голос 09-30.webm',
    ]);
    request.flush(taskDetails());
    await fixture.whenStable();

    expect(fixture.componentInstance.voice()).toBeNull();
  });

  it('keeps the text of an unsent answer and restores it, then forgets it after «Сдать»', async () => {
    localStorage.clear();
    const first = await render(taskDetails({ status: 'ASSIGNED', submissions: [] }));
    first.fixture.componentInstance.text.setValue('черновик');
    await first.fixture.whenStable();
    expect(readableText(first.host)).toContain('черновик сохранён');
    expect(localStorage.getItem('tb.homework.draft.t-1')).toBe('черновик');
    first.fixture.destroy();
    TestBed.resetTestingModule();

    const { fixture, host, backend } = await render(
      taskDetails({ status: 'ASSIGNED', submissions: [] }),
    );
    expect(fixture.componentInstance.text.value).toBe('черновик');
    buttonByText(host, 'Сдать').click();
    backend.expectOne('/api/me/homework/tasks/t-1/submissions').flush(taskDetails());
    await fixture.whenStable();
    expect(localStorage.getItem('tb.homework.draft.t-1')).toBeNull();
    expect(readableText(host)).not.toContain('черновик сохранён');
  });

  it('drops the draft when the text is cleared and does not restore it into accepted work', async () => {
    localStorage.setItem('tb.homework.draft.t-1', 'старое');
    const accepted = await render(taskDetails({ status: 'ACCEPTED', grade: '5' }));
    expect(accepted.fixture.componentInstance.text.value).toBe('');
    accepted.fixture.destroy();
    TestBed.resetTestingModule();

    const { fixture } = await render(taskDetails({ status: 'ASSIGNED', submissions: [] }));
    fixture.componentInstance.text.setValue('  ');
    expect(localStorage.getItem('tb.homework.draft.t-1')).toBeNull();
  });

  it('docks the answer at the bottom on a phone only', async () => {
    const wide = await render(taskDetails({ status: 'ASSIGNED', submissions: [] }));
    expect(wide.host.querySelector('.tb-bottom-actions')).toBeNull();
    expect(wide.host.querySelector('.tb-task__side')).not.toBeNull();
    wide.fixture.destroy();
    TestBed.resetTestingModule();

    TestBed.configureTestingModule({ providers: testProviders(screenWidth(400)) });
    const fixture = TestBed.createComponent(MyTaskPage);
    fixture.componentRef.setInput('taskId', 't-1');
    await fixture.whenStable();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/me/homework/tasks/t-1')
      .flush(taskDetails({ status: 'ASSIGNED', submissions: [] }));
    await fixture.whenStable();
    expect(hostElement(fixture).querySelector('.tb-task__answer.tb-bottom-actions')).not.toBeNull();
  });

  it('requires text or files', async () => {
    const { fixture, host, backend } = await render(
      taskDetails({ status: 'ASSIGNED', submissions: [] }),
    );

    buttonByText(host, 'Сдать').click();
    await fixture.whenStable();

    expect(readableText(host)).toContain('Напишите ответ или прикрепите файл');
    backend.expectNone('/api/me/homework/tasks/t-1/submissions');
  });

  it('shows backend errors', async () => {
    const { fixture, host, backend } = await render(
      taskDetails({ status: 'ASSIGNED', submissions: [] }),
    );
    fixture.componentInstance.files.set([new File(['x'], 'virus.exe')]);

    await fixture.componentInstance.submit();
    backend
      .expectOne('/api/me/homework/tasks/t-1/submissions')
      .flush(
        { status: 422, code: 'file.type-not-allowed' },
        { status: 422, statusText: 'Unprocessable' },
      );
    await fixture.whenStable();

    expect(readableText(host)).toContain('Такой тип файла загружать нельзя');
  });

  it('shows a returned work with the previous attempt and a second one prefilled from it', async () => {
    const { host, fixture } = await render(
      taskDetails({
        status: 'RETURNED',
        teacherComment: 'Исправь №3',
        reviewedAt: '2026-09-06T15:20:00Z',
        overdue: true,
      }),
    );

    const text = readableText(host);
    expect(text).toContain('Вернули на доработку Исправь №3');
    expect(text).toContain('Первая попытка');
    expect(text).toContain('Вторая попытка');
    expect(text).toContain('Ответ прошлой попытки скопирован');
    expect(requireElement(host, '#answer-text', HTMLTextAreaElement).value).toBe('Мой ответ');
    expect(buttonByText(host, 'Сдать снова')).toBeTruthy();
    // the copied text is not a draft of this device until the student edits it
    expect(text).not.toContain('черновик сохранён');
    expect(fixture.componentInstance.text.value).toBe('Мой ответ');
  });

  it('keeps the device draft of a returned work over the previous answer', async () => {
    localStorage.setItem('tb.homework.draft.t-1', 'Новый текст');
    try {
      const { host } = await render(taskDetails({ status: 'RETURNED' }));
      expect(requireElement(host, '#answer-text', HTMLTextAreaElement).value).toBe('Новый текст');
      expect(readableText(host)).not.toContain('Ответ прошлой попытки скопирован');
    } finally {
      localStorage.removeItem('tb.homework.draft.t-1');
    }
  });

  it('shows an accepted work as its grade, the comment, the folded answer and the next task', async () => {
    const context = configure();
    const fixture = TestBed.createComponent(MyTaskPage);
    fixture.componentRef.setInput('taskId', 't-1');
    fixture.componentRef.setInput('next', 't-2');
    await fixture.whenStable();
    context.backend.expectOne('/api/me/homework/tasks/t-1').flush(
      taskDetails({
        status: 'ACCEPTED',
        grade: '5',
        teacherComment: 'Отлично',
        reviewedAt: '2026-09-06T15:20:00Z',
        assignment: { ...taskDetails().assignment, dueAt: null },
      }),
    );
    await fixture.whenStable();
    const host = hostElement(fixture);

    const text = readableText(host);
    expect(text).toContain('Принято 5');
    expect(text).toContain('Комментарий учителя Отлично');
    expect(text).not.toContain('Без срока');
    expect(text).toContain('Мой ответ текст, 1 файл');
    expect(host.querySelector('#answer-text')).toBeNull();
    expect(text).not.toContain('решение.jpg');
    expect(
      requireElement(host, 'a[href="/cabinet/homework/t-2"]', HTMLAnchorElement).textContent,
    ).toContain('Следующее задание');

    // the assignment and its materials fold away under the result
    expect(text).not.toContain('условие.pdf');
    buttonByText(host, 'Задание').click();
    await fixture.whenStable();
    buttonByText(host, 'условие.pdf').click();
    context.backend.expectOne('/api/me/homework/attachments/f-1').flush(new Blob(['pdf']));
    expect(context.saved).toEqual(['условие.pdf']);

    buttonByText(host, 'Мой ответ').click();
    await fixture.whenStable();
    expect(readableText(host)).toContain('решение.jpg');
  });
});
