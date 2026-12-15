import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Snackbar } from '@core/snackbar/snackbar';
import { aBoard, aLinkBoard } from '@testing/boards-fixtures';
import { bodyText, buttonByText } from '@testing/dom';
import { fakeInsertChannels } from '@testing/insert-channel-fake';
import { testProviders } from '@testing/setup';
import { BoardClipboard } from './board-clipboard';
import { BoardInsert, INSERT_CHANNEL } from './board-insert';
import { Placed, ToBoardDialog } from './to-board-dialog';

describe('ToBoardDialog', () => {
  let fixture: ComponentFixture<ToBoardDialog>;
  let backend: HttpTestingController;
  let clipboard: BoardClipboard;
  let insert: BoardInsert;
  let open: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ToBoardDialog],
      providers: testProviders({ provide: INSERT_CHANNEL, useValue: () => null }),
    });
    backend = TestBed.inject(HttpTestingController);
    clipboard = TestBed.inject(BoardClipboard);
    insert = TestBed.inject(BoardInsert);
    open = vi.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    backend.verify();
    fixture.destroy();
    vi.restoreAllMocks();
    // a material handed to a board must not reach the board editor of another spec in this worker
    localStorage.clear();
  });

  async function show(rich = true): Promise<ToBoardDialog> {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(rich);
    fixture = TestBed.createComponent(ToBoardDialog);
    fixture.componentRef.setInput('title', 'Дроби');
    fixture.componentRef.setInput('markdown', 'Решите');
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  it('opens an Excalidraw board with the material on it', async () => {
    const dialog = await show();
    backend.expectOne('/api/teacher/boards').flush([aBoard({ title: 'Физика' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');
    const placed: string[] = [];
    dialog.placed.subscribe((done) => placed.push(done.board.id));

    expect(bodyText()).toContain('Если доска уже открыта');
    expect(bodyText()).toContain('материал появится в центре');
    await dialog.place('image');
    expect(placed).toEqual(['board-1']);
    await fixture.whenStable();

    expect(put).toHaveBeenCalledWith('board-1', {
      title: 'Дроби',
      markdown: 'Решите',
      mode: 'image',
    });
    expect(open).toHaveBeenCalledWith('/teacher/boards/board-1', '_blank', 'noopener');
    expect(bodyText()).toContain('материал уже на ней');
    expect(bodyText()).toContain('Открыть доску «Физика»');
  });

  it('moves the material the way chosen in the list with one action', async () => {
    const dialog = await show();
    backend.expectOne('/api/teacher/boards').flush([aBoard({ title: 'Физика' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');
    expect(document.body.querySelector('#to-board-mode-text')).toHaveProperty('checked', true);

    document.body.querySelector<HTMLInputElement>('#to-board-mode-image')?.click();
    await fixture.whenStable();
    buttonByText(document.body, 'Перенести').click();
    await fixture.whenStable();

    expect(put).toHaveBeenCalledWith('board-1', expect.objectContaining({ mode: 'image' }));
    expect(dialog.visible()).toBe(true);
    expect(bodyText()).toContain('материал уже на ней');
  });

  it('does not offer the picture for an external board without the rich clipboard', async () => {
    const dialog = await show(false);
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();
    const copyText = vi.spyOn(clipboard, 'copyText').mockResolvedValue();

    expect(document.body.querySelector('#to-board-mode-image')).toHaveProperty('disabled', true);
    buttonByText(document.body, 'Перенести').click();
    await fixture.whenStable();

    expect(copyText).toHaveBeenCalled();
    expect(dialog.visible()).toBe(true);
  });

  it('moves the pages with the same action', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    const material = {
      title: 'Spotlight',
      mode: 'pages' as const,
      pictures: ['/api/teacher/textbooks/tb-1/pages/2'],
    };
    fixture.componentRef.setInput('pages', material);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aBoard()]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');

    expect(document.body.querySelector('[role="radiogroup"]')).toBeNull();
    buttonByText(document.body, 'Перенести').click();
    await fixture.whenStable();

    expect(put).toHaveBeenCalledWith('board-1', material);
  });

  it('puts a written assignment in a dated frame with its pictures', async () => {
    const dialog = await show();
    fixture.componentRef.setInput('frame', 'Дроби · 12.10.2026');
    fixture.componentRef.setInput('pictures', ['/api/teacher/homework/attachments/f-1']);
    backend
      .expectOne('/api/teacher/boards')
      .flush([aBoard({ title: 'Физика' }), aLinkBoard({ id: 'link-1', title: 'Miro' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');

    expect(bodyText()).toContain('задание появится во фрейме');
    await dialog.place('text');

    expect(put).toHaveBeenCalledWith('board-1', {
      title: 'Дроби',
      markdown: 'Решите',
      mode: 'assignment',
      frame: 'Дроби · 12.10.2026',
      text: 'text',
      pictures: ['/api/teacher/homework/attachments/f-1'],
    });

    dialog.chosen.set('link-1');
    await fixture.whenStable();
    expect(bodyText()).toContain('Скопируется только текст задания');
  });

  it('copies the material for an external board chosen in the list and opens it', async () => {
    const dialog = await show();
    backend.expectOne('/api/teacher/boards').flush([aBoard(), aLinkBoard()]);
    await fixture.whenStable();

    expect(document.body.querySelector('p-select#to-board-board, p-select')).not.toBeNull();
    expect(dialog.chosen()).toBe('board-1');
    dialog.chosen.set('board-2');
    await fixture.whenStable();
    expect(bodyText()).toContain('нажмите на ней Ctrl+V');
    const copyText = vi.spyOn(clipboard, 'copyText').mockResolvedValue();

    await dialog.place('text');
    await fixture.whenStable();

    expect(copyText).toHaveBeenCalledWith('Дроби', 'Решите');
    expect(open).toHaveBeenCalledWith('https://app.holst.so/board/1', '_blank', 'noopener');
    expect(bodyText()).toContain('Текст в буфере обмена');
  });

  it('copies a picture for an external board', async () => {
    const dialog = await show();
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();
    const copyImage = vi.spyOn(clipboard, 'copyImage').mockResolvedValue();

    await dialog.place('image');
    await fixture.whenStable();

    expect(copyImage).toHaveBeenCalledWith('Дроби', 'Решите');
    expect(bodyText()).toContain('Картинка в буфере обмена');
  });

  it('explains when the browser refuses to copy', async () => {
    const dialog = await show(false);
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();
    expect(bodyText()).toContain('только когда портал открыт по https');
    vi.spyOn(clipboard, 'copyText').mockRejectedValue(new Error('denied'));

    await dialog.place('text');
    await fixture.whenStable();

    expect(bodyText()).toContain('Браузер не дал скопировать материал');
    expect(open).not.toHaveBeenCalled();
  });

  it('tells where to create boards when there are none', async () => {
    const dialog = await show();
    backend.expectOne('/api/teacher/boards').flush([]);
    await fixture.whenStable();

    expect(bodyText()).toContain('Создайте доску в разделе «Доски»');
    await dialog.place('text');
    expect(open).not.toHaveBeenCalled();
  });

  it('puts pages of a textbook only on an Excalidraw board', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    const material = {
      title: 'Spotlight 5, с. 2-3',
      mode: 'pages' as const,
      pictures: ['/api/teacher/textbooks/tb-1/pages/2'],
    };
    fixture.componentRef.setInput('pages', material);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard(), aBoard({ title: 'Физика' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');

    expect(bodyText()).toContain('Выберите доску');
    expect(bodyText()).toContain('если она уже открыта');
    expect(bodyText()).not.toContain('Холст');
    expect(bodyText()).not.toContain('Текстом');
    await fixture.componentInstance.placePages(material);
    await fixture.whenStable();

    expect(put).toHaveBeenCalledWith('board-1', material);
    expect(open).toHaveBeenCalledWith('/teacher/boards/board-1', '_blank', 'noopener');
    expect(bodyText()).toContain('страницы уже на ней');
  });

  it('says when there is no Excalidraw board for the pages', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    const material = { title: 'Скан', mode: 'pages' as const, pictures: [] };
    fixture.componentRef.setInput('pages', material);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();

    expect(bodyText()).toContain('Досок портала пока нет');
    await fixture.componentInstance.placePages(material);
    expect(open).not.toHaveBeenCalled();
  });

  it('offers only the boards of the students of an assignment', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    fixture.componentRef.setInput('students', ['s-1', 's-2']);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards?studentId=s-1&studentId=s-2').flush([aBoard()]);
    await fixture.whenStable();
    expect(fixture.componentInstance.chosen()).toBe('board-1');

    fixture.componentInstance.visible.set(false);
    fixture.componentRef.setInput('students', []);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(bodyText()).toContain('У учеников задания досок нет');
    expect(bodyText()).toContain('Откройте доску ученикам задания');
  });

  it('delivers live to an already open Excalidraw board without opening a new tab', async () => {
    const bus = fakeInsertChannels();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ToBoardDialog],
      providers: testProviders({ provide: INSERT_CHANNEL, useValue: bus.open }),
    });
    backend = TestBed.inject(HttpTestingController);
    clipboard = TestBed.inject(BoardClipboard);
    insert = TestBed.inject(BoardInsert);
    open = vi.spyOn(window, 'open').mockReturnValue(null);
    const snackbar = vi.spyOn(TestBed.inject(Snackbar), 'success');
    const received: unknown[] = [];
    const stop = insert.listen('board-1', (m) => received.push(m));

    const dialog = await show();
    backend.expectOne('/api/teacher/boards').flush([aBoard({ title: 'Физика' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');
    const emitted: Placed[] = [];
    dialog.placed.subscribe((done) => emitted.push(done));

    await dialog.place('text');
    await fixture.whenStable();

    expect(received).toEqual([{ title: 'Дроби', markdown: 'Решите', mode: 'text' }]);
    expect(put).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(dialog.visible()).toBe(false);
    expect(emitted).toEqual([
      expect.objectContaining({ mode: 'text', live: true, href: '/teacher/boards/board-1' }),
    ]);
    expect(snackbar).toHaveBeenCalledWith('Добавлено на открытую доску «Физика»');
    stop();
  });

  it('uploads a PNG snippet for an Excalidraw board and hands off its API URL', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    const blob = new Blob(['png-bytes'], { type: 'image/png' });
    fixture.componentRef.setInput('snippet', { title: 'Фрагмент', blob });
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aBoard({ title: 'Физика' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');

    expect(document.body.querySelector('[role="radiogroup"]')).toBeNull();
    expect(bodyText()).toContain('Фрагмент появится на доске картинкой');

    buttonByText(document.body, 'Перенести').click();
    const upload = backend.expectOne((req) => req.url.startsWith('/api/boards/board-1/files/'));
    expect(upload.request.method).toBe('PUT');
    expect(upload.request.body).toBe(blob);
    const fileId = upload.request.url.split('/').at(-1) ?? '';
    upload.flush(null);
    await fixture.whenStable();

    expect(put).toHaveBeenCalledWith('board-1', {
      title: 'Фрагмент',
      mode: 'picture',
      picture: `/api/boards/board-1/files/${fileId}`,
      fileId,
    });
    expect(open).toHaveBeenCalledWith('/teacher/boards/board-1', '_blank', 'noopener');
    expect(bodyText()).toContain('материал уже на ней');
  });

  it('reports when uploading a PNG snippet fails', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    const blob = new Blob(['png-bytes'], { type: 'image/png' });
    fixture.componentRef.setInput('snippet', { title: 'Фрагмент', blob });
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aBoard()]);
    await fixture.whenStable();

    const placing = fixture.componentInstance.placeSnippet({ title: 'Фрагмент', blob });
    const upload = backend.expectOne((req) => req.url.startsWith('/api/boards/board-1/files/'));
    upload.flush(null, { status: 500, statusText: 'Error' });
    await placing;
    await fixture.whenStable();

    expect(bodyText()).toContain('Не удалось загрузить картинку на доску');
    expect(open).not.toHaveBeenCalled();
  });

  it('copies a PNG snippet to the clipboard for an external board and handles missing rich clipboard', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(true);
    fixture = TestBed.createComponent(ToBoardDialog);
    const blob = new Blob(['png-bytes'], { type: 'image/png' });
    fixture.componentRef.setInput('snippet', { title: 'Фрагмент', blob });
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();
    const copyBlob = vi.spyOn(clipboard, 'copyBlob').mockResolvedValue();

    expect(bodyText()).toContain('Фрагмент скопируется картинкой');
    await fixture.componentInstance.placeSnippet({ title: 'Фрагмент', blob });
    await fixture.whenStable();

    expect(copyBlob).toHaveBeenCalledWith(blob);
    expect(open).toHaveBeenCalledWith('https://app.holst.so/board/1', '_blank', 'noopener');
    expect(bodyText()).toContain('Картинка в буфере обмена');

    copyBlob.mockRejectedValueOnce(new Error('denied'));
    await fixture.componentInstance.placeSnippet({ title: 'Фрагмент', blob });
    await fixture.whenStable();
    expect(bodyText()).toContain('Браузер не дал скопировать материал');

    fixture.destroy();
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(false);
    fixture = TestBed.createComponent(ToBoardDialog);
    fixture.componentRef.setInput('snippet', { title: 'Фрагмент', blob });
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();

    expect(bodyText()).toContain('только когда портал открыт по https');
    expect(bodyText()).not.toContain('Перенести');
  });

  it('places an audio or video embed on an Excalidraw board (including live insert)', async () => {
    const bus = fakeInsertChannels();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ToBoardDialog],
      providers: testProviders({ provide: INSERT_CHANNEL, useValue: bus.open }),
    });
    backend = TestBed.inject(HttpTestingController);
    clipboard = TestBed.inject(BoardClipboard);
    insert = TestBed.inject(BoardInsert);
    open = vi.spyOn(window, 'open').mockReturnValue(null);
    const snackbar = vi.spyOn(TestBed.inject(Snackbar), 'success');
    const embed = {
      title: 'Аудирование 1',
      mode: 'embed' as const,
      url: '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio',
      mediaKind: 'audio' as const,
    };

    fixture = TestBed.createComponent(ToBoardDialog);
    fixture.componentRef.setInput('embed', embed);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aBoard({ title: 'Физика' })]);
    await fixture.whenStable();
    const put = vi.spyOn(insert, 'put');

    expect(document.body.querySelector('[role="radiogroup"]')).toBeNull();
    expect(bodyText()).toContain('На доске появится встроенный плеер');

    // Cold open when no board tab is open
    buttonByText(document.body, 'Перенести').click();
    await vi.waitFor(() => {
      expect(put).toHaveBeenCalledWith('board-1', embed);
    });
    await fixture.whenStable();
    expect(open).toHaveBeenCalledWith('/teacher/boards/board-1', '_blank', 'noopener');
    expect(bodyText()).toContain('материал уже на ней');

    // Live insert when a board tab is already open
    const received: unknown[] = [];
    const stop = insert.listen('board-1', (m) => received.push(m));
    put.mockClear();
    await fixture.componentInstance.placeEmbed(embed);
    await fixture.whenStable();

    expect(received).toEqual([embed]);
    expect(put).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
    expect(snackbar).toHaveBeenCalledWith('Добавлено на открытую доску «Физика»');
    expect(fixture.componentInstance.visible()).toBe(false);
    stop();
  });

  it('copies an absolute link for an external board when placing an embed', async () => {
    vi.spyOn(clipboard, 'canWriteRich').mockReturnValue(false);
    fixture = TestBed.createComponent(ToBoardDialog);
    const embed = {
      title: 'Видеоурок',
      mode: 'embed' as const,
      url: '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=video',
      mediaKind: 'video' as const,
    };
    fixture.componentRef.setInput('embed', embed);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    backend.expectOne('/api/teacher/boards').flush([aLinkBoard()]);
    await fixture.whenStable();
    const copyLink = vi.spyOn(clipboard, 'copyLink').mockResolvedValue();

    // Copying a plain link works without HTTPS rich clipboard
    expect(bodyText()).not.toContain('только когда портал открыт по https');
    expect(bodyText()).toContain('Ссылка на материал скопируется');

    buttonByText(document.body, 'Перенести').click();
    await fixture.whenStable();

    const expectedUrl = new URL(embed.url, document.location.origin).href;
    expect(copyLink).toHaveBeenCalledWith(expectedUrl);
    expect(open).toHaveBeenCalledWith('https://app.holst.so/board/1', '_blank', 'noopener');
    expect(bodyText()).toContain('Ссылка скопирована — вставьте её на доску');

    copyLink.mockRejectedValueOnce(new Error('denied'));
    await fixture.componentInstance.placeEmbed(embed);
    await fixture.whenStable();
    expect(bodyText()).toContain('Браузер не дал скопировать материал');

    // No board selected is a safe no-op
    fixture.componentInstance.chosen.set(null);
    await fixture.componentInstance.placeEmbed(embed);
  });
});
