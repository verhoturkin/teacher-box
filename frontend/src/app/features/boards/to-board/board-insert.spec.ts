import { TestBed } from '@angular/core/testing';
import { fakeInsertChannels } from '@testing/insert-channel-fake';
import {
  BoardInsert,
  EmbedMaterial,
  INSERT_CHANNEL,
  INSERT_TTL_MS,
  PictureMaterial,
} from './board-insert';

describe('BoardInsert', () => {
  let insert: BoardInsert;
  let bus: ReturnType<typeof fakeInsertChannels>;
  const material = { title: 'Дроби', markdown: 'Решите', mode: 'text' as const };

  beforeEach(() => {
    localStorage.clear();
    bus = fakeInsertChannels();
    TestBed.configureTestingModule({
      providers: [{ provide: INSERT_CHANNEL, useValue: bus.open }],
    });
    insert = TestBed.inject(BoardInsert);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hands a material to its board once', () => {
    insert.put('b1', material, 1000);

    expect(insert.take('b2', 1000)).toBeNull();
    expect(insert.take('b1', 1000 + INSERT_TTL_MS)).toEqual(material);
    expect(insert.take('b1', 1000)).toBeNull();
  });

  it('forgets an old or a broken material', () => {
    insert.put('b1', material, 1000);
    expect(insert.take('b1', 1001 + INSERT_TTL_MS)).toBeNull();

    localStorage.setItem('tb.board-insert.b1', '{"title":1}');
    expect(insert.take('b1')).toBeNull();
    localStorage.setItem('tb.board-insert.b1', 'not json');
    expect(insert.take('b1')).toBeNull();
    localStorage.setItem('tb.board-insert.b1', 'null');
    expect(insert.take('b1')).toBeNull();
  });

  it('hands pages of a textbook, only with API addresses', () => {
    const pages = {
      title: 'Spotlight 5, с. 2',
      mode: 'pages' as const,
      pictures: ['/api/teacher/textbooks/tb-1/pages/2'],
    };
    insert.put('b1', pages, 1000);
    expect(insert.take('b1', 1000)).toEqual(pages);

    insert.put('b1', { ...pages, pictures: ['https://evil.example/x.png'] }, 1000);
    expect(insert.take('b1', 1000)).toBeNull();
    localStorage.setItem('tb.board-insert.b1', '{"title":"x","mode":"pages","pictures":3,"at":1}');
    expect(insert.take('b1', 1)).toBeNull();
  });

  it('hands a written assignment with its frame and pictures', () => {
    const assignment = {
      title: 'Дроби',
      markdown: 'Решите',
      mode: 'assignment' as const,
      frame: 'Дроби · 12.10.2026',
      text: 'image' as const,
      pictures: ['/api/teacher/homework/attachments/f-1'],
    };
    insert.put('b1', assignment, 1000);
    expect(insert.take('b1', 1000)).toEqual(assignment);

    insert.put('b1', { ...assignment, pictures: ['https://evil.example/x.png'] }, 1000);
    expect(insert.take('b1', 1000)).toBeNull();
    localStorage.setItem(
      'tb.board-insert.b1',
      '{"title":"x","markdown":"","mode":"assignment","frame":"x","text":"html","pictures":[],"at":1}',
    );
    expect(insert.take('b1', 1)).toBeNull();
    localStorage.setItem('tb.board-insert.b1', '{"title":"x","mode":"text","at":1}');
    expect(insert.take('b1', 1)).toBeNull();
  });

  it('hands an uploaded PNG snippet, only with an API address and fileId', () => {
    const picture: PictureMaterial = {
      title: 'Фрагмент',
      mode: 'picture',
      picture: '/api/boards/b1/files/f-1',
      fileId: 'f-1',
    };
    insert.put('b1', picture, 1000);
    expect(insert.take('b1', 1000)).toEqual(picture);

    insert.put('b1', { ...picture, picture: 'https://evil.example/x.png' }, 1000);
    expect(insert.take('b1', 1000)).toBeNull();
    insert.put('b1', { ...picture, fileId: '' }, 1000);
    expect(insert.take('b1', 1000)).toBeNull();
  });

  it('hands an embed material only with an allowed embed URL and valid mediaKind', () => {
    const audio: EmbedMaterial = {
      title: 'Аудирование',
      mode: 'embed',
      url: '/media/textbooks/12345678-1234-4abc-8def-1234567890ab?kind=audio',
      mediaKind: 'audio',
    };
    insert.put('b1', audio, 1000);
    expect(insert.take('b1', 1000)).toEqual(audio);

    const video: EmbedMaterial = {
      title: 'Урок',
      mode: 'embed',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    };
    insert.put('b1', video, 1000);
    expect(insert.take('b1', 1000)).toEqual(video);

    insert.put('b1', { ...audio, url: 'https://evil.example/x.mp3' }, 1000);
    expect(insert.take('b1', 1000)).toBeNull();
    localStorage.setItem(
      'tb.board-insert.b1',
      '{"title":"x","mode":"embed","url":"/media/textbooks/12345678-1234-4abc-8def-1234567890ab","mediaKind":"pdf","at":1}',
    );
    expect(insert.take('b1', 1)).toBeNull();
  });

  it('works without the storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => {
      insert.put('b1', material);
    }).not.toThrow();
    expect(insert.take('b1')).toBeNull();
  });

  it('delivers live to an open board tab and avoids double-inserting across duplicate tabs', async () => {
    const first: unknown[] = [];
    const second: unknown[] = [];
    const otherBoard: unknown[] = [];
    const stopFirst = insert.listen('b1', (m) => first.push(m));
    const stopSecond = insert.listen('b1', (m) => second.push(m));
    const stopOther = insert.listen('b2', (m) => otherBoard.push(m));

    await expect(insert.deliver('b1', material, 50)).resolves.toBe(true);
    expect(first).toEqual([material]);
    expect(second).toEqual([]);
    expect(otherBoard).toEqual([]);

    stopFirst();
    stopSecond();
    stopOther();
    expect(bus.openCount()).toBe(0);

    await expect(insert.deliver('b1', material, 10)).resolves.toBe(false);
  });

  it('ignores malformed BroadcastChannel messages and handles unavailable channels', async () => {
    const received: unknown[] = [];
    const stop = insert.listen('b1', (m) => received.push(m));
    const rogue = bus.open('tb.board-insert');
    rogue.postMessage(null);
    rogue.postMessage({ type: 'insert', id: 'x', boardId: 'b1', tabId: 'wrong', material });
    rogue.close();
    expect(received).toEqual([]);
    stop();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: INSERT_CHANNEL, useValue: () => null }],
    });
    const noChannel = TestBed.inject(BoardInsert);
    await expect(noChannel.deliver('b1', material)).resolves.toBe(false);
    expect(() => {
      noChannel.listen('b1', () => undefined)();
    }).not.toThrow();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: INSERT_CHANNEL,
          useValue: () => {
            throw new Error('blocked');
          },
        },
      ],
    });
    const broken = TestBed.inject(BoardInsert);
    await expect(broken.deliver('b1', material)).resolves.toBe(false);
  });
});
