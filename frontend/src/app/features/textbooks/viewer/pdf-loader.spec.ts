import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { fakePdf } from '@testing/pdf-fake';
import {
  PDFJS_CMAP_DIR,
  PDFJS_STANDARD_FONTS_DIR,
  PDFJS_WORKER_FILE,
  PDF_IMPORTS,
  PdfEngine,
  PdfLoader,
  PdfjsRuntime,
  createPdfEngine,
  pdfAssetUrls,
} from './pdf-loader';

class FakeRenderingCancelledException extends Error {
  constructor(message = 'cancelled') {
    super(message);
    this.name = 'RenderingCancelledException';
  }
}

class FakeAbortException extends Error {
  constructor(message = 'aborted') {
    super(message);
    this.name = 'AbortException';
  }
}

interface RawMockResult {
  readonly runtime: PdfjsRuntime;
  readonly getDocumentCalls: unknown[];
  readonly renderCalls: unknown[];
  readonly workerOptions: { workerSrc: string };
  readonly cleaned: { count: number };
  readonly destroyed: { count: number };
  readonly cancelled: { render: number; textLayer: number };
  triggerProgress(loaded: number, total: number): void;
}

/** Builds a minimal typed mock of `pdfjs-dist` so `createPdfEngine` can be tested without a worker. */
function rawPdfjsMock(): RawMockResult {
  const getDocumentCalls: unknown[] = [];
  const renderCalls: unknown[] = [];
  const workerOptions = { workerSrc: '' };
  const cleaned = { count: 0 };
  const destroyed = { count: 0 };
  const cancelled = { render: 0, textLayer: 0 };
  let progressCallback: (progress: {
    loaded: number;
    total: number;
    percent: number;
  }) => void = () => undefined;

  class FakeTextLayer {
    readonly textDivs: HTMLElement[] = [];
    readonly textContentItemsStr: string[] = ['Hello', 'world'];
    private readonly container: HTMLElement;

    constructor(params: { container: HTMLElement }) {
      this.container = params.container;
    }

    render(): Promise<void> {
      const span = this.container.ownerDocument.createElement('span');
      span.textContent = 'Hello';
      this.container.append(span);
      this.textDivs.push(span);
      return Promise.resolve();
    }

    cancel(): void {
      cancelled.textLayer++;
    }
  }

  const rawPage = {
    pageNumber: 1,
    rotate: 90,
    getViewport: ({ scale, rotation = 90 }: { scale: number; rotation?: number }) => ({
      viewBox: [0, 0, 600, 800],
      userUnit: 1,
      offsetX: 0,
      offsetY: 0,
      transform: [scale, 0, 0, scale, 0, 0],
      width: 600 * scale,
      height: 800 * scale,
      scale,
      rotation,
      rawDims: {},
      clone: () => {
        throw new Error('not used');
      },
      convertToViewportPoint: () => [0, 0],
      convertToPdfPoint: () => [0, 0],
    }),
    render: (params: unknown) => {
      renderCalls.push(params);
      return {
        promise: Promise.resolve(),
        cancel: () => {
          cancelled.render++;
        },
      };
    },
    streamTextContent: () => new ReadableStream(),
    getTextContent: () =>
      Promise.resolve({
        items: [
          { str: 'Line 1', hasEOL: true },
          { type: 'beginMarkedContent' },
          { str: 'Line 2', hasEOL: false },
        ],
      }),
    cleanup: () => {
      cleaned.count++;
      return true;
    },
  };

  const rawDocument = {
    numPages: 3,
    getPage: () => Promise.resolve(rawPage),
  };

  const rawTask = {
    promise: Promise.resolve(rawDocument),
    get onProgress(): unknown {
      return progressCallback;
    },
    set onProgress(fn: unknown) {
      if (typeof fn === 'function') {
        progressCallback = (progress) => {
          Reflect.apply(fn, undefined, [progress]);
        };
      }
    },
    destroy: () => {
      destroyed.count++;
      return Promise.resolve();
    },
  };

  const runtime: PdfjsRuntime = {
    GlobalWorkerOptions: workerOptions,
    getDocument: (params) => {
      getDocumentCalls.push(params);
      return rawTask;
    },
    TextLayer: FakeTextLayer,
    RenderingCancelledException: FakeRenderingCancelledException,
    AbortException: FakeAbortException,
  };

  return {
    runtime,
    getDocumentCalls,
    renderCalls,
    workerOptions,
    cleaned,
    destroyed,
    cancelled,
    triggerProgress(loaded, total) {
      progressCallback({ loaded, total, percent: Math.round((loaded / total) * 100) });
    },
  };
}

describe('PdfLoader', () => {
  function setup(importEngine: (baseUri: string) => Promise<PdfEngine>): PdfLoader {
    TestBed.configureTestingModule({
      providers: [{ provide: PDF_IMPORTS, useValue: importEngine }],
    });
    return TestBed.inject(PdfLoader);
  }

  it('derives self-hosted worker, cmap and standard font URLs from baseURI (no CDN)', () => {
    const urls = pdfAssetUrls('https://portal.example/');

    expect(urls).toEqual({
      workerSrc: `https://portal.example/${PDFJS_WORKER_FILE}`,
      cMapUrl: `https://portal.example/${PDFJS_CMAP_DIR}`,
      standardFontDataUrl: `https://portal.example/${PDFJS_STANDARD_FONTS_DIR}`,
    });
  });

  it('imports PDF.js once and shares the loaded engine across concurrent callers', async () => {
    const fake = fakePdf(2);
    const importEngine = vi.fn(() => Promise.resolve(fake.engine));
    const loader = setup(importEngine);

    const [first, second] = await Promise.all([loader.load(), loader.load()]);

    expect(first).toBe(fake.engine);
    expect(second).toBe(fake.engine);
    expect(importEngine).toHaveBeenCalledTimes(1);
    expect(importEngine).toHaveBeenCalledWith(TestBed.inject(DOCUMENT).baseURI);
  });

  it('retries after a failed chunk import', async () => {
    const fake = fakePdf(1);
    const importEngine = vi
      .fn<(baseUri: string) => Promise<PdfEngine>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(fake.engine);
    const loader = setup(importEngine);

    await expect(loader.load()).rejects.toThrow('offline');
    await expect(loader.load()).resolves.toBe(fake.engine);
    expect(importEngine).toHaveBeenCalledTimes(2);
  });

  it('provides the real dynamic import factory by default', () => {
    expect(TestBed.inject(PDF_IMPORTS)).toBeTypeOf('function');
  });
});

describe('createPdfEngine', () => {
  it('configures self-hosted worker, cmaps, standard fonts and Range streaming', async () => {
    const mock = rawPdfjsMock();
    const engine = createPdfEngine(mock.runtime, 'https://portal.example/');

    expect(mock.workerOptions.workerSrc).toBe(`https://portal.example/${PDFJS_WORKER_FILE}`);

    const task = engine.loadDocument({
      url: '/api/teacher/textbooks/42/file',
      httpHeaders: { Authorization: 'Bearer token-1' },
      withCredentials: false,
      rangeChunkSize: 131_072,
    });

    expect(mock.getDocumentCalls).toEqual([
      {
        url: '/api/teacher/textbooks/42/file',
        httpHeaders: { Authorization: 'Bearer token-1' },
        withCredentials: false,
        rangeChunkSize: 131_072,
        cMapUrl: `https://portal.example/${PDFJS_CMAP_DIR}`,
        cMapPacked: true,
        standardFontDataUrl: `https://portal.example/${PDFJS_STANDARD_FONTS_DIR}`,
        useWasm: false,
        disableRange: false,
        disableStream: false,
      },
    ]);

    const seenProgress: { loaded: number; total: number }[] = [];
    task.onProgress = (progress) => {
      seenProgress.push(progress);
    };
    expect(task.onProgress).toBeTypeOf('function');
    mock.triggerProgress(512, 1024);
    expect(seenProgress).toEqual([{ loaded: 512, total: 1024 }]);

    const pdf = await task.promise;
    expect(pdf.numPages).toBe(3);

    const page = await pdf.getPage(1);
    expect(page.pageNumber).toBe(1);
    expect(page.rotate).toBe(90);

    const viewport = page.getViewport({ scale: 1.5 });
    expect(viewport.width).toBe(900);
    expect(viewport.height).toBe(1200);

    const canvas = document.createElement('canvas');
    const renderTask = page.render({
      canvas,
      viewport,
      transform: [2, 0, 0, 2, -10, -20],
      background: '#ffffff',
    });
    await renderTask.promise;
    renderTask.cancel();
    expect(mock.renderCalls).toHaveLength(1);
    expect(mock.cancelled.render).toBe(1);

    // Fallback viewport resolution when a plain PdfViewport object is passed.
    const fallbackTask = page.render({
      canvas,
      viewport: { width: 600, height: 800, scale: 1, rotation: 0 },
    });
    await fallbackTask.promise;
    expect(mock.renderCalls).toHaveLength(2);

    const container = document.createElement('div');
    const textLayer = page.renderTextLayer(container, viewport);
    await textLayer.promise;
    expect(textLayer.textDivs).toHaveLength(1);
    expect(textLayer.textItems).toEqual(['Hello', 'world']);
    textLayer.cancel();
    expect(mock.cancelled.textLayer).toBe(1);

    expect(await page.getText()).toBe('Line 1\nLine 2');

    page.cleanup();
    expect(mock.cleaned.count).toBe(1);

    await pdf.destroy();
    await task.destroy();
    expect(mock.destroyed.count).toBe(2);
  });

  it('identifies cancellation errors from PDF.js and plain Error names', () => {
    const mock = rawPdfjsMock();
    const engine = createPdfEngine(mock.runtime, 'https://portal.example/');

    expect(engine.isCancelledError(new FakeRenderingCancelledException())).toBe(true);
    expect(engine.isCancelledError(new FakeAbortException())).toBe(true);
    const namedError = new Error('stopped');
    namedError.name = 'AbortException';
    expect(engine.isCancelledError(namedError)).toBe(true);
    expect(engine.isCancelledError(new Error('network'))).toBe(false);
    expect(engine.isCancelledError('string')).toBe(false);
  });
});

describe('fakePdf', () => {
  it('simulates document loading, rendering, text layer, search text and cleanup', async () => {
    const fake = fakePdf([
      { width: 400, height: 600, rotate: 0, text: 'Alpha\nBeta' },
      { width: 400, height: 600, rotate: 90 },
    ]);

    const task = fake.engine.loadDocument({ url: '/api/teacher/textbooks/1/file' });
    expect(fake.sources).toHaveLength(1);

    const pdf = await task.promise;
    expect(pdf.numPages).toBe(2);

    const page1 = await pdf.getPage(1);
    const vp1 = page1.getViewport({ scale: 2 });
    expect(vp1).toEqual({ width: 800, height: 1200, scale: 2, rotation: 0 });
    expect(await page1.getText()).toBe('Alpha\nBeta');

    const canvas = document.createElement('canvas');
    const render = page1.render({ canvas, viewport: vp1 });
    await render.promise;
    render.cancel();
    expect(fake.renders[0]?.cancelled).toBe(true);

    const container = document.createElement('div');
    const layer = page1.renderTextLayer(container, vp1);
    await layer.promise;
    expect(layer.textItems).toEqual(['Alpha', 'Beta']);
    expect(layer.textDivs.map((el) => el.textContent)).toEqual(['Alpha', 'Beta']);
    layer.cancel();
    expect(fake.textLayers[0]?.cancelled).toBe(true);

    page1.cleanup();
    expect(fake.cleanedPages).toEqual([1]);

    const page2 = await pdf.getPage(2);
    expect(page2.getViewport({ scale: 1 })).toEqual({
      width: 600,
      height: 400,
      scale: 1,
      rotation: 90,
    });
    await expect(pdf.getPage(9)).rejects.toThrow('Page 9 out of range');

    await pdf.destroy();
    await task.destroy();
    expect(fake.destroyedDocuments).toBe(1);
    expect(fake.destroyedTasks).toBe(1);

    const err = new Error('cancelled');
    err.name = 'RenderingCancelledException';
    expect(fake.engine.isCancelledError(err)).toBe(true);
    expect(fake.engine.isCancelledError(new Error('other'))).toBe(false);
  });
});
