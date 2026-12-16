import { HttpTestingController } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { aBoardContent } from '@testing/boards-fixtures';
import { buttonByText, hostElement } from '@testing/dom';
import { FakeIsland, anElement, fakeExcalidraw, fakeScene } from '@testing/excalidraw-fake';
import { fakeInsertChannels } from '@testing/insert-channel-fake';
import { fakeLiveSockets } from '@testing/live-fake';
import { testProviders } from '@testing/setup';
import { BoardBackupsDialog } from '../teacher/board-backups-dialog';
import { BoardInsert, INSERT_CHANNEL } from '../to-board/board-insert';
import { ThemeMode } from '@core/theme/theme-mode';
import { BoardCanvas } from './board-canvas';
import { LIVE_SOCKET } from './board-live';
import { BoardPage, PAN_KEY, WHEEL_KEY } from './board-page';
import { POINTER_INTERVAL_MS } from './board-live';
import { ExcalidrawLoader } from './excalidraw-loader';

describe('BoardPage', () => {
  let fixture: ComponentFixture<BoardPage>;
  let backend: HttpTestingController;
  let island: FakeIsland;
  let host: HTMLElement;
  let sockets: ReturnType<typeof fakeLiveSockets>;
  let channels: ReturnType<typeof fakeInsertChannels>;

  function render(area: 'teacher' | 'cabinet' = 'teacher'): void {
    configure();
    create(area);
  }

  function configure(): void {
    island = fakeExcalidraw();
    sockets = fakeLiveSockets();
    channels = fakeInsertChannels();
    TestBed.configureTestingModule({
      imports: [BoardPage],
      providers: testProviders(
        { provide: ExcalidrawLoader, useValue: { load: () => Promise.resolve(island.modules) } },
        { provide: LIVE_SOCKET, useValue: sockets.open },
        { provide: INSERT_CHANNEL, useValue: channels.open },
      ),
    });
    backend = TestBed.inject(HttpTestingController);
  }

  function create(area: 'teacher' | 'cabinet'): void {
    fixture = TestBed.createComponent(BoardPage);
    fixture.componentRef.setInput('id', 'board-1');
    fixture.componentRef.setInput('area', area);
    fixture.detectChanges();
    host = hostElement(fixture);
  }

  /** The board arrives, Excalidraw mounts and hands out its API. */
  async function open(content = aBoardContent()): Promise<ReturnType<typeof fakeScene>> {
    backend.expectOne('/api/boards/board-1').flush(content);
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
    const scene = fakeScene();
    Reflect.apply(island.last().excalidrawAPI ?? fail, undefined, [scene.access]);
    // The live channel asks for its ticket at once.
    backend.expectOne({ method: 'POST', url: '/api/boards/board-1/live' }).flush({ ticket: 't-1' });
    await vi.waitFor(() => {
      expect(sockets.sockets).toHaveLength(1);
    });
    return scene;
  }

  beforeEach(() => {
    // another spec of this worker may have left a material for «board-1» in the shared storage
    localStorage.clear();
  });

  afterEach(() => {
    fixture.destroy();
    backend.verify();
  });

  it.each([3_999_999, 4_000_000])(
    'warns the teacher at the size threshold: %s',
    async (sceneChars) => {
      render();
      await open(aBoardContent({ sceneChars }));
      fixture.detectChanges();
      expect(host.textContent.includes('Доска почти заполнена')).toBe(sceneChars >= 4_000_000);
    },
  );

  it('does not ask a student to make a backup', async () => {
    render('cabinet');
    await open(aBoardContent({ sceneChars: 4_900_000 }));
    fixture.detectChanges();
    expect(host.textContent).not.toContain('Доска почти заполнена');
  });

  it('opens the teacher’s board full screen with its way back and its menu', async () => {
    render();
    await open();

    expect(host.querySelector('h1')?.textContent).toContain('Алгебра');
    expect(host.querySelector('a[href="/teacher/materials?tab=boards"]')?.textContent).toContain(
      'Доски',
    );
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Сохранено');
    expect(island.last()).toMatchObject({ theme: 'light', langCode: 'ru-RU' });
    expect(island.menu.map((item) => item.label)).toEqual([
      'Вернуться к доскам',
      'Резервные копии',
    ]);
    expect(host.querySelector('.tb-board-page__bar')?.textContent).not.toContain('Резервные копии');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    island.menu[0]?.onSelect();
    expect(navigate).toHaveBeenCalledWith(['/teacher/materials'], {
      queryParams: { tab: 'boards' },
    });

    island.menu[1]?.onSelect();
    await fixture.whenStable();
    const backups = fixture.debugElement
      .query(By.directive(BoardBackupsDialog))
      .injector.get(BoardBackupsDialog);
    expect(backups.visible()).toBe(true);
    backend.expectOne('/api/teacher/boards/board-1/backups').flush([]);
    backups.restored.emit();
    backend.expectOne('/api/boards/board-1/scene?since=3').flush(null, {
      status: 204,
      statusText: 'No Content',
    });
  });

  it('goes back where the board was opened from in the portal', async () => {
    configure();
    // the board is reached from another page of the portal
    const router = TestBed.inject(Router);
    router.resetConfig([
      { path: 'home', children: [] },
      { path: 'board', children: [] },
    ]);
    await router.navigateByUrl('/home');
    await router.navigateByUrl('/board');
    create('teacher');
    await open();
    const back = vi.spyOn(TestBed.inject(Location), 'back').mockReturnValue(undefined);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(host.querySelector('a[href="/teacher/materials?tab=boards"]')).toBeNull();
    expect(island.menu[0]?.label).toBe('Назад');
    buttonByText(host, 'Назад').click();
    island.menu[0]?.onSelect();

    expect(back).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('gives the student their way back and no copies', async () => {
    render('cabinet');
    await open();

    expect(host.querySelector('a[href="/cabinet/materials?tab=boards"]')?.textContent).toContain(
      'Мои доски',
    );
    expect(island.menu.map((item) => item.label)).toEqual(['Вернуться к доскам']);
    expect(host.textContent).not.toContain('Резервные копии');

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    island.menu[0]?.onSelect();
    expect(navigate).toHaveBeenCalledWith(['/cabinet/materials'], {
      queryParams: { tab: 'boards' },
    });
  });

  it('switches the portal theme, the board’s grid, the wheel and the pan button from the menu', async () => {
    localStorage.removeItem(WHEEL_KEY);
    localStorage.removeItem(PAN_KEY);
    render('cabinet');
    const scene = await open();
    const theme = TestBed.inject(ThemeMode);
    const update = vi.spyOn(scene.access, 'updateScene');

    expect(
      island.settings.map((setting) => ('title' in setting ? setting.title : setting.label)),
    ).toEqual(['Тема', 'Сетка', 'Колесо мыши', 'Перемещение доски']);
    expect(island.setting(theme.choice() === 'system' ? 'Как в системе' : 'Светлая').checked).toBe(
      true,
    );
    island.setting('Тёмная').onSelect();
    fixture.detectChanges();
    expect(theme.choice()).toBe('dark');
    expect(island.setting('Тёмная').checked).toBe(true);
    expect(island.last().theme).toBe('dark');
    theme.choose('system');

    expect(island.setting('Сетка').checked).toBe(false);
    island.setting('Сетка').onSelect();
    expect(update).toHaveBeenCalledWith({
      appState: { gridModeEnabled: true },
      captureUpdate: 'EVENTUALLY',
    });
    Reflect.apply(island.last().onChange ?? fail, undefined, [
      [],
      { ...scene.state.appState, gridModeEnabled: true },
      {},
    ]);
    fixture.detectChanges();
    expect(island.setting('Сетка').checked).toBe(true);

    expect(island.setting('Масштаб').checked).toBe(true);
    island.setting('Прокрутка (тачпад)').onSelect();
    fixture.detectChanges();
    expect(island.setting('Прокрутка (тачпад)').checked).toBe(true);
    expect(localStorage.getItem(WHEEL_KEY)).toBe('scroll');
    const canvas = fixture.debugElement.query(By.directive(BoardCanvas)).injector.get(BoardCanvas);
    expect(canvas.wheel()).toBe('scroll');

    expect(island.setting('Средняя кнопка').checked).toBe(true);
    expect(canvas.pan()).toBe('middle');
    island.setting('Правая кнопка').onSelect();
    fixture.detectChanges();
    expect(island.setting('Правая кнопка').checked).toBe(true);
    expect(localStorage.getItem(PAN_KEY)).toBe('right');
    expect(canvas.pan()).toBe('right');

    localStorage.removeItem(WHEEL_KEY);
    localStorage.removeItem(PAN_KEY);
    backend.match(() => true);
  });

  it('restores the saved right-button pan preference from device storage', async () => {
    localStorage.setItem(PAN_KEY, 'right');
    render('cabinet');
    await open();

    const canvas = fixture.debugElement.query(By.directive(BoardCanvas)).injector.get(BoardCanvas);
    expect(canvas.pan()).toBe('right');
    expect(island.setting('Правая кнопка').checked).toBe(true);
  });

  it('works with the others in real time: their cursors, strokes and saves', async () => {
    render('cabinet');
    const scene = await open();
    const socket = sockets.last();
    expect(socket.url).toContain('/api/public/boards/live?ticket=t-1');
    expect(island.last().isCollaborating).toBe(false);

    socket.receive({
      type: 'welcome',
      you: 'me',
      peers: [{ id: 'p-1', name: 'Учитель', color: 0 }],
    });
    fixture.detectChanges();
    expect(island.last().isCollaborating).toBe(true);
    expect(scene.state.updates.at(-1)).toMatchObject({
      collaborators: new Map([['p-1', expect.objectContaining({ username: 'Учитель' })]]),
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    Reflect.apply(island.last().onPointerUpdate ?? fail, undefined, [
      { pointer: { x: 5, y: 6, tool: 'pointer' }, button: 'down', pointersMap: new Map() },
    ]);
    await vi.advanceTimersByTimeAsync(POINTER_INTERVAL_MS);
    vi.useRealTimers();
    expect(socket.sent).toEqual([{ type: 'pointer', x: 5, y: 6, tool: 'pointer', button: 'down' }]);

    socket.receive({ type: 'elements', id: 'p-1', elements: [anElement('t', 1)] });
    expect(scene.state.elements.map((element) => element.id)).toEqual(['t']);

    socket.receive({ type: 'saved', sceneVersion: 4 });
    backend.expectOne('/api/boards/board-1/scene?since=3').flush(null, {
      status: 204,
      statusText: 'No Content',
    });

    fixture.destroy();
    expect(socket.closedByEditor).toBe(true);
  });

  it('keeps the user’s library on the server', async () => {
    render('cabinet');
    await open();
    const library = island.last().library ?? fail();
    const item = { id: 'circle', status: 'unpublished', created: 1, elements: [] };

    const loaded = library.load();
    backend.expectOne('/api/boards/library').flush([item]);
    await expect(loaded).resolves.toEqual([item]);

    const broken = library.load();
    backend.expectOne('/api/boards/library').flush([{ id: 'no-elements' }]);
    await expect(broken).resolves.toEqual([]);

    const saved = library.save([]);
    const request = backend.expectOne({ method: 'PUT', url: '/api/boards/library' });
    expect(request.request.body).toEqual([]);
    request.flush([]);
    await expect(saved).resolves.toBeUndefined();
  });

  it('saves before leaving and asks when the server is away', async () => {
    render();
    const scene = await open();
    const page = fixture.componentInstance;
    const initial = page.canLeave();
    await vi.waitFor(() => {
      backend.expectOne({ method: 'DELETE', url: '/api/boards/board-1/preview' }).flush(null);
    });
    await expect(initial).resolves.toBe(true);

    const elements = [anElement('new', 1)];
    scene.state.elements = elements;
    Reflect.apply(island.last().onChange ?? fail, undefined, [elements, scene.state.appState, {}]);
    const leaving = page.canLeave();
    await Promise.resolve();
    backend.expectOne({ method: 'PUT', url: '/api/boards/board-1/scene' }).flush(null, {
      status: 503,
      statusText: 'Unavailable',
    });
    const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    await vi.waitFor(() => {
      expect(confirm).toHaveBeenCalled();
    });
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Нет связи');
    confirm.mock.calls[0]?.[0].accept?.();
    await expect(leaving).resolves.toBe(true);
  });

  it.each(['teacher', 'cabinet'] as const)(
    'sends the preview of the drawing when a %s leaves',
    async (area) => {
      render(area);
      const scene = await open();
      scene.state.elements = [anElement('new', 1)];
      const leaving = fixture.componentInstance.canLeave();
      await vi.waitFor(() => {
        backend.expectOne({ method: 'PUT', url: '/api/boards/board-1/preview' }).flush(null);
      });
      await expect(leaving).resolves.toBe(true);
    },
  );

  it('clears the preview when the student leaves an empty board', async () => {
    render('cabinet');
    await open();
    const leaving = fixture.componentInstance.canLeave();
    await vi.waitFor(() => {
      backend.expectOne({ method: 'DELETE', url: '/api/boards/board-1/preview' }).flush(null);
    });
    await expect(leaving).resolves.toBe(true);
  });

  it('saves when the tab is hidden and asks for changes when it is back', async () => {
    render();
    await open();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));

    backend.expectOne('/api/boards/board-1/scene?since=3').flush(null, {
      status: 204,
      statusText: 'No Content',
    });
    await vi.waitFor(() => {
      backend.expectOne({ method: 'DELETE', url: '/api/boards/board-1/preview' }).flush(null);
    });
  });

  it('puts the material from «На доску» on the board', async () => {
    render();
    TestBed.inject(BoardInsert).put('board-1', { title: 'Дроби', markdown: '', mode: 'text' });
    const scene = await open();

    await vi.waitFor(() => {
      expect(scene.state.elements).toEqual([expect.objectContaining({ text: 'Дроби' })]);
    });
  });

  it('receives live inserts over BroadcastChannel while open and stops on destroy', async () => {
    render();
    const scene = await open();
    const insert = TestBed.inject(BoardInsert);

    await expect(
      insert.deliver('board-1', { title: 'Вживую', markdown: 'Текст', mode: 'text' }, 50),
    ).resolves.toBe(true);
    await vi.waitFor(() => {
      expect(scene.state.elements).toEqual([expect.objectContaining({ text: 'Вживую\n\nТекст' })]);
    });

    await expect(
      insert.deliver(
        'board-1',
        {
          title: 'Аудио',
          mode: 'embed',
          url: '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio',
          mediaKind: 'audio',
        },
        50,
      ),
    ).resolves.toBe(true);
    await vi.waitFor(() => {
      expect(scene.state.elements).toContainEqual(
        expect.objectContaining({
          type: 'embeddable',
          link: '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio',
        }),
      );
    });

    fixture.destroy();
    await expect(
      insert.deliver('board-1', { title: 'После закрытия', markdown: '', mode: 'text' }, 10),
    ).resolves.toBe(false);
  });

  it('offers the link of an external board', async () => {
    render();
    backend
      .expectOne('/api/boards/board-1')
      .flush(aBoardContent({ kind: 'LINK', url: 'https://app.holst.so/board/1', elements: [] }));
    await fixture.whenStable();

    expect(host.querySelector('a[href="https://app.holst.so/board/1"]')).not.toBeNull();
    expect(host.querySelector('tb-board-canvas')).toBeNull();
    await expect(
      TestBed.inject(BoardInsert).deliver(
        'board-1',
        { title: 'Не на внешнюю', markdown: '', mode: 'text' },
        10,
      ),
    ).resolves.toBe(false);
    await expect(fixture.componentInstance.canLeave()).resolves.toBe(true);
  });

  it('retries a board that did not load', async () => {
    render();
    backend.expectOne('/api/boards/board-1').flush(null, { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    expect(host.textContent).toContain('Не удалось загрузить доску');

    buttonByText(host, 'Повторить').click();
    await open();
    expect(host.querySelector('tb-board-canvas')).not.toBeNull();
  });

  it('loads embedded portal media using the teacher endpoint and maps HTTP errors', async () => {
    render('teacher');
    await open();
    const loadMedia = island.last().loadMedia;
    expect(loadMedia).toBeDefined();
    if (!loadMedia) return;

    const audio = new Blob(['mp3'], { type: 'audio/mpeg' });
    const okPromise = loadMedia('12345678-1234-4abc-8def-1234567890ab');
    backend
      .expectOne('/api/teacher/textbooks/12345678-1234-4abc-8def-1234567890ab/file')
      .flush(audio);
    expect(await okPromise).toEqual({ ok: true, blob: audio });

    const notFoundPromise = loadMedia('12345678-1234-4abc-8def-1234567890ab');
    backend
      .expectOne('/api/teacher/textbooks/12345678-1234-4abc-8def-1234567890ab/file')
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(await notFoundPromise).toEqual({ ok: false, reason: 'not-found' });

    const failedPromise = loadMedia('12345678-1234-4abc-8def-1234567890ab');
    backend
      .expectOne('/api/teacher/textbooks/12345678-1234-4abc-8def-1234567890ab/file')
      .flush(null, { status: 500, statusText: 'Server Error' });
    expect(await failedPromise).toEqual({ ok: false, reason: 'failed' });
  });

  it('loads embedded portal media using the student endpoint and maps 403 to forbidden', async () => {
    render('cabinet');
    await open();
    const loadMedia = island.last().loadMedia;
    expect(loadMedia).toBeDefined();
    if (!loadMedia) return;

    const forbiddenPromise = loadMedia('12345678-1234-4abc-8def-1234567890ab');
    backend
      .expectOne('/api/me/textbooks/12345678-1234-4abc-8def-1234567890ab/file')
      .flush(null, { status: 403, statusText: 'Forbidden' });
    expect(await forbiddenPromise).toEqual({ ok: false, reason: 'forbidden' });
  });
});

function fail(): never {
  throw new Error('Excalidraw got no callback');
}
