import { anElement, fakeExcalidraw, fakeScene } from '@testing/excalidraw-fake';
import {
  BESIDE_GAP,
  EMBED_AUDIO_HEIGHT,
  EMBED_AUDIO_WIDTH,
  EMBED_VIDEO_HEIGHT,
  EMBED_VIDEO_WIDTH,
  FALLBACK_WIDTH_SCALE,
  FRAME_PADDING,
  PAGE_GAP,
  InsertAccess,
  TEXT_WIDTH,
  insertMaterial,
  viewportCentre,
} from './material-insert';

type Listener = Parameters<NonNullable<InsertAccess['onChange']>>[0];

describe('insertMaterial', () => {
  const island = fakeExcalidraw();
  const noPictures = (): Promise<Blob> => Promise.reject(new Error('No pictures'));
  const picture = {
    picture: vi.fn(() => Promise.resolve(new Blob(['png'], { type: 'image/png' }))),
  };

  const originalGetContext = HTMLCanvasElement.prototype.getContext;

  afterEach(() => {
    Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
    Reflect.deleteProperty(document, 'fonts');
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    vi.restoreAllMocks();
  });

  it('finds the centre of the view in the scene', () => {
    expect(
      viewportCentre({ scrollX: -100, scrollY: 50, zoom: { value: 2 }, width: 800, height: 600 }),
    ).toEqual({ x: 300, y: 100 });
  });

  it('puts the text of a material at the centre', async () => {
    const { access, state } = fakeScene([anElement('a', 1)]);

    await insertMaterial(
      access,
      island.modules,
      { title: 'Дроби', markdown: 'Решите', mode: 'text' },
      picture,
      noPictures,
    );

    expect(state.elements).toHaveLength(2);
    expect(state.elements[1]).toMatchObject({
      type: 'text',
      text: 'Дроби\n\nРешите',
      x: 400 - TEXT_WIDTH / 2,
      y: 300,
    });
    expect(state.elements[1]?.locked).not.toBe(true);
    expect(state.updates).toEqual([expect.objectContaining({ captureUpdate: 'IMMEDIATELY' })]);
  });

  it('waits until the editor has loaded its drawing', async () => {
    const { access, state } = fakeScene();
    state.appState = { ...state.appState, isLoading: true };
    const listeners: Listener[] = [];
    const stop = vi.fn();
    const loading: InsertAccess = {
      ...access,
      onChange: (listener) => {
        listeners.push(listener);
        return stop;
      },
    };
    const appState = (isLoading: boolean) => ({ ...access.getAppState(), isLoading });

    const inserted = insertMaterial(
      loading,
      island.modules,
      { title: 'Дроби', markdown: '', mode: 'text' },
      picture,
      noPictures,
    );
    await Promise.resolve();
    listeners[0]?.([], appState(true), {});
    await Promise.resolve();
    expect(state.updates).toEqual([]);

    // the loaded drawing replaces the scene, then the material goes on it
    state.elements = [anElement('loaded', 1)];
    listeners[0]?.([], appState(false), {});
    await inserted;
    expect(stop).toHaveBeenCalledOnce();
    expect(state.elements.map((element) => element.id)).toEqual(['loaded', 'new-0']);
  });

  it('puts a picture of a material at the centre with its file', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1600);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(400);
    const { access, state } = fakeScene();

    await insertMaterial(
      access,
      island.modules,
      { title: 'Дроби', markdown: 'Решите', mode: 'image' },
      picture,
      noPictures,
    );

    const [file] = Object.values(state.files);
    expect(file?.mimeType).toBe('image/png');
    expect(state.elements[0]).toMatchObject({
      type: 'image',
      fileId: file?.id,
      width: 800,
      height: 200,
      x: 0,
      y: 200,
      locked: true,
    });
  });

  it('puts pages in a row inside a frame named after them', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1240);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1754);
    const fetched: string[] = [];
    const pictures = (url: string): Promise<Blob> => {
      fetched.push(url);
      return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
    };
    const { access, state } = fakeScene([anElement('a', 1)]);

    await insertMaterial(
      access,
      island.modules,
      { title: 'Spotlight 5, с. 2-3', mode: 'pages', pictures: ['/api/p/2', '/api/p/3'] },
      picture,
      pictures,
    );

    expect(fetched).toEqual(['/api/p/2', '/api/p/3']);
    expect(Object.values(state.files)).toHaveLength(2);
    // the view centre is (400, 300); two pages 620 wide with a gap of 24
    const rowWidth = 2 * 620 + PAGE_GAP;
    expect(state.elements.slice(1)).toEqual([
      expect.objectContaining({
        type: 'image',
        x: 400 - rowWidth / 2,
        y: 300 - 877 / 2,
        width: 620,
        locked: true,
      }),
      expect.objectContaining({
        type: 'image',
        x: 400 - rowWidth / 2 + 620 + PAGE_GAP,
        y: 300 - 877 / 2,
        locked: true,
      }),
      expect.objectContaining({
        type: 'frame',
        name: 'Spotlight 5, с. 2-3',
        children: ['page-0', 'page-1'],
        x: 400 - rowWidth / 2 - FRAME_PADDING,
        width: rowWidth + 2 * FRAME_PADDING,
        height: 877 + 2 * FRAME_PADDING,
      }),
    ]);
    expect(state.elements[3]?.locked).not.toBe(true);
  });

  it('puts a written assignment in a dated frame: the text, then its pictures', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1240);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1754);
    const fetched: string[] = [];
    const pictures = (url: string): Promise<Blob> => {
      fetched.push(url);
      return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
    };
    const measuring = {
      convertToExcalidrawElements: vi.fn(
        (skeletons: Parameters<typeof island.modules.convertToExcalidrawElements>[0]) =>
          island.modules
            .convertToExcalidrawElements(skeletons)
            .map((element) =>
              element.type === 'text' ? { ...element, width: 300, height: 200 } : element,
            ),
      ),
    };
    const { access, state } = fakeScene();
    const scrollToContent = vi.fn();

    await insertMaterial(
      { ...access, scrollToContent },
      measuring,
      {
        title: 'Дроби',
        markdown: 'Решите',
        mode: 'assignment',
        frame: 'Дроби · 12.10.2026',
        text: 'text',
        pictures: ['/api/f/1', '/api/p/2'],
      },
      picture,
      pictures,
    );

    expect(fetched).toEqual(['/api/f/1', '/api/p/2']);
    // the view centre is (400, 300): the text 300 wide, two pages 620 wide, gaps of 24; the pages are taller
    const rowWidth = 300 + 2 * 620 + 2 * PAGE_GAP;
    const left = 400 - rowWidth / 2;
    const top = 300 - 877 / 2;
    expect(state.elements).toEqual([
      expect.objectContaining({ type: 'text', text: 'Дроби\n\nРешите', x: left, y: top }),
      expect.objectContaining({
        type: 'image',
        x: left + 300 + PAGE_GAP,
        y: top,
        width: 620,
        locked: true,
      }),
      expect.objectContaining({
        type: 'image',
        x: left + 300 + 620 + 2 * PAGE_GAP,
        y: top,
        locked: true,
      }),
      expect.objectContaining({
        type: 'frame',
        name: 'Дроби · 12.10.2026',
        children: ['page-0', 'page-1', 'page-2'],
        x: left - FRAME_PADDING,
        y: top - FRAME_PADDING,
        width: rowWidth + 2 * FRAME_PADDING,
        height: 877 + 2 * FRAME_PADDING,
      }),
    ]);
    expect(state.elements[0]?.locked).not.toBe(true);
    expect(state.elements[3]?.locked).not.toBe(true);
    expect(scrollToContent).toHaveBeenCalled();
  });

  it('puts the task of an assignment as a picture of its text, alone in its frame', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1600);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(400);
    const { access, state } = fakeScene();

    await insertMaterial(
      access,
      island.modules,
      {
        title: 'Дроби',
        markdown: 'Решите',
        mode: 'assignment',
        frame: 'Дроби · 12.10.2026',
        text: 'image',
        pictures: [],
      },
      picture,
      noPictures,
    );

    expect(picture.picture).toHaveBeenCalled();
    expect(state.elements).toEqual([
      expect.objectContaining({
        type: 'image',
        x: 0,
        y: 200,
        width: 800,
        height: 200,
        locked: true,
      }),
      expect.objectContaining({
        type: 'frame',
        children: ['page-0'],
        width: 800 + 2 * FRAME_PADDING,
      }),
    ]);
    expect(state.elements[1]?.locked).not.toBe(true);
  });

  it('puts pages to the right of the drawing and shows them', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1240);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1754);
    const { access, state } = fakeScene([
      anElement('a', 1, { x: 100, y: -50, width: 200, height: 100 }),
      anElement('b', 1, { x: 900, y: -500, width: 50, height: 50, isDeleted: true }),
    ]);
    const scrollToContent = vi.fn();

    await insertMaterial(
      { ...access, scrollToContent },
      island.modules,
      { title: 'Скан', mode: 'pages', pictures: ['/api/p/1'] },
      picture,
      () => Promise.resolve(new Blob(['png'], { type: 'image/png' })),
    );

    expect(state.elements[2]).toMatchObject({
      type: 'image',
      x: 300 + BESIDE_GAP + FRAME_PADDING,
      y: -50 + FRAME_PADDING,
      locked: true,
    });
    expect(state.elements[3]).toMatchObject({ type: 'frame', x: 300 + BESIDE_GAP, y: -50 });
    expect(state.elements[3]?.locked).not.toBe(true);
    expect(scrollToContent).toHaveBeenCalledWith(state.elements.slice(2), {
      fitToContent: true,
      animate: true,
    });
  });

  it('puts an uploaded PNG snippet at the centre of an empty board and scrolls to it', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(400);
    const { access, state } = fakeScene();
    const scrollToContent = vi.fn();
    const fetched: string[] = [];

    await insertMaterial(
      { ...access, scrollToContent },
      island.modules,
      {
        title: 'Фрагмент',
        mode: 'picture',
        picture: '/api/boards/b1/files/f-1',
        fileId: 'f-1',
      },
      picture,
      (url) => {
        fetched.push(url);
        return Promise.resolve(new Blob(['png'], { type: 'image/png' }));
      },
    );

    expect(fetched).toEqual(['/api/boards/b1/files/f-1']);
    expect(state.files['f-1']?.mimeType).toBe('image/png');
    expect(state.elements).toEqual([
      expect.objectContaining({
        type: 'image',
        fileId: 'f-1',
        width: 400,
        height: 200,
        x: 200,
        y: 200,
        locked: true,
      }),
    ]);
    expect(scrollToContent).toHaveBeenCalledWith(state.elements, {
      fitToContent: true,
      animate: true,
    });
  });

  it('puts an uploaded PNG snippet beside existing elements', async () => {
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: () => Promise.resolve(),
    });
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(600);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(400);
    const { access, state } = fakeScene([
      anElement('a', 1, { x: 100, y: -50, width: 200, height: 100 }),
    ]);

    await insertMaterial(
      access,
      island.modules,
      {
        title: 'Фрагмент',
        mode: 'picture',
        picture: '/api/boards/b1/files/f-2',
        fileId: 'f-2',
      },
      picture,
      () => Promise.resolve(new Blob(['png'], { type: 'image/png' })),
    );

    expect(state.elements[1]).toMatchObject({
      type: 'image',
      fileId: 'f-2',
      width: 300,
      height: 200,
      x: 300 + BESIDE_GAP,
      y: -50,
      locked: true,
    });
  });

  it('loads Excalifont before measuring Cyrillic text for a frame', async () => {
    const events: string[] = [];
    const load = vi.fn(() => {
      events.push('fonts.load');
      return Promise.resolve([{}]);
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
    const measuring = {
      convertToExcalidrawElements: vi.fn(
        (skeletons: Parameters<typeof island.modules.convertToExcalidrawElements>[0]) => {
          events.push('convert');
          return island.modules
            .convertToExcalidrawElements(skeletons)
            .map((element) =>
              element.type === 'text' ? { ...element, width: 420, height: 60 } : element,
            );
        },
      ),
    };
    const { access, state } = fakeScene();

    await insertMaterial(
      access,
      measuring,
      {
        title: 'Задание для проверки живой вставки',
        markdown: '',
        mode: 'assignment',
        frame: 'Задание · 12.10.2026',
        text: 'text',
        pictures: [],
      },
      picture,
      noPictures,
    );

    expect(load).toHaveBeenCalledWith('20px Excalifont', 'Задание для проверки живой вставки');
    expect(events).toEqual(['fonts.load', 'convert', 'convert']);
    expect(state.elements[1]).toMatchObject({
      type: 'frame',
      width: 420 + 2 * FRAME_PADDING,
    });
  });

  it('adds a horizontal safety margin when the hand-drawn font did not load', async () => {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: vi.fn(() => Promise.resolve([])) },
    });
    const measuring = {
      convertToExcalidrawElements: vi.fn(
        (skeletons: Parameters<typeof island.modules.convertToExcalidrawElements>[0]) =>
          island.modules
            .convertToExcalidrawElements(skeletons)
            .map((element) =>
              element.type === 'text' ? { ...element, width: 320, height: 30 } : element,
            ),
      ),
    };
    const { access, state } = fakeScene();

    await insertMaterial(
      access,
      measuring,
      {
        title: 'Задание для проверки живой вставки',
        markdown: '',
        mode: 'assignment',
        frame: 'Задание · 12.10.2026',
        text: 'text',
        pictures: [],
      },
      picture,
      noPictures,
    );

    const expectedWidth = Math.ceil(320 * FALLBACK_WIDTH_SCALE);
    expect(state.elements[1]).toMatchObject({
      type: 'frame',
      width: expectedWidth + 2 * FRAME_PADDING,
    });
  });

  it('uses canvas glyph bounds when Cyrillic glyphs overhang advance width', async () => {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: vi.fn(() => Promise.resolve([{}])) },
    });
    const context = {
      font: '',
      measureText: vi.fn(() => ({
        width: 340,
        actualBoundingBoxLeft: -2,
        actualBoundingBoxRight: 365,
      })),
    };
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => context,
    });
    const measuring = {
      convertToExcalidrawElements: vi.fn(
        (skeletons: Parameters<typeof island.modules.convertToExcalidrawElements>[0]) =>
          island.modules
            .convertToExcalidrawElements(skeletons)
            .map((element) =>
              element.type === 'text' ? { ...element, width: 340, height: 30 } : element,
            ),
      ),
    };
    const { access, state } = fakeScene();

    await insertMaterial(
      access,
      measuring,
      {
        title: 'Задание для проверки живой вставки',
        markdown: '',
        mode: 'assignment',
        frame: 'Задание · 12.10.2026',
        text: 'text',
        pictures: [],
      },
      picture,
      noPictures,
    );

    expect(state.elements[1]).toMatchObject({
      type: 'frame',
      width: 367 + 2 * FRAME_PADDING,
    });
  });

  it('places an audio embeddable centred on an empty board and scrolls to it', async () => {
    const { access, state } = fakeScene();
    const scrollToContent = vi.fn();
    const url = '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio';

    await insertMaterial(
      { ...access, scrollToContent },
      island.modules,
      { title: 'Аудирование', mode: 'embed', url, mediaKind: 'audio' },
      picture,
      noPictures,
    );

    expect(state.elements).toEqual([
      expect.objectContaining({
        type: 'embeddable',
        link: url,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        width: EMBED_AUDIO_WIDTH,
        height: EMBED_AUDIO_HEIGHT,
        x: 400 - EMBED_AUDIO_WIDTH / 2,
        y: 300 - EMBED_AUDIO_HEIGHT / 2,
      }),
    ]);
    expect(state.elements[0]?.locked).not.toBe(true);
    expect(scrollToContent).toHaveBeenCalledWith(state.elements, {
      fitToContent: true,
      animate: true,
    });
  });

  it('places a video embeddable beside existing elements and infers audio size from canonical URL', async () => {
    const { access, state } = fakeScene([
      anElement('a', 1, { x: 100, y: -50, width: 200, height: 100 }),
    ]);
    const videoUrl = '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=video';

    await insertMaterial(
      access,
      island.modules,
      { title: 'Видеоурок', mode: 'embed', url: videoUrl },
      picture,
      noPictures,
    );

    expect(state.elements[1]).toMatchObject({
      type: 'embeddable',
      link: videoUrl,
      width: EMBED_VIDEO_WIDTH,
      height: EMBED_VIDEO_HEIGHT,
      x: 300 + BESIDE_GAP,
      y: -50,
    });
    expect(state.elements[1]?.locked).not.toBe(true);

    const audioUrl = '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio';
    await insertMaterial(
      access,
      island.modules,
      { title: 'Аудио без hint', mode: 'embed', url: audioUrl },
      picture,
      noPictures,
    );

    expect(state.elements[2]).toMatchObject({
      type: 'embeddable',
      link: audioUrl,
      width: EMBED_AUDIO_WIDTH,
      height: EMBED_AUDIO_HEIGHT,
      x: 300 + BESIDE_GAP + EMBED_VIDEO_WIDTH + BESIDE_GAP,
      y: -50,
    });
    expect(state.elements[2]?.locked).not.toBe(true);
  });
});
