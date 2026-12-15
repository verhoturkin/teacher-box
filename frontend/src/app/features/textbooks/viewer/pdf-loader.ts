import { DOCUMENT, Injectable, InjectionToken, inject } from '@angular/core';
import type { OnProgressParameters, PageViewport } from 'pdfjs-dist';

/** Self-hosted PDF.js worker, CMaps and standard fonts (angular.json → `pdfjs-assets/`): no CDN, CSP stays `'self'`. */
export const PDFJS_WORKER_FILE = 'pdfjs-assets/pdf.worker.min.mjs';
export const PDFJS_CMAP_DIR = 'pdfjs-assets/cmaps/';
export const PDFJS_STANDARD_FONTS_DIR = 'pdfjs-assets/standard_fonts/';

/** Absolute same-origin URLs of the self-hosted PDF.js assets derived from `document.baseURI`. */
export interface PdfAssetUrls {
  readonly workerSrc: string;
  readonly cMapUrl: string;
  readonly standardFontDataUrl: string;
}

export function pdfAssetUrls(baseUri: string): PdfAssetUrls {
  return {
    workerSrc: new URL(PDFJS_WORKER_FILE, baseUri).href,
    cMapUrl: new URL(PDFJS_CMAP_DIR, baseUri).href,
    standardFontDataUrl: new URL(PDFJS_STANDARD_FONTS_DIR, baseUri).href,
  };
}

/** Page geometry at a given scale and rotation. */
export interface PdfViewport {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly rotation: number;
}

/** Running canvas render that can be cancelled when zoom or page changes. */
export interface PdfRenderTask {
  readonly promise: Promise<void>;
  cancel(): void;
}

/** Parameters for rendering a page (or a cropped region via `transform`) onto a canvas. */
export interface PdfRenderOptions {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: PdfViewport;
  /** Optional 2D affine matrix `[a, b, c, d, e, f]` applied before the viewport (HiDPI or crop). */
  readonly transform?: readonly [number, number, number, number, number, number];
  /** Canvas background CSS colour; defaults to white inside PDF.js. */
  readonly background?: string;
}

/** Running text-layer render for selection, copy and search highlights. */
export interface PdfTextLayerTask {
  readonly promise: Promise<void>;
  /** Text spans placed into the container, in document order. */
  readonly textDivs: readonly HTMLElement[];
  /** Strings matching `textDivs` one-to-one. */
  readonly textItems: readonly string[];
  cancel(): void;
}

/** One page of an open PDF document. */
export interface PdfPage {
  readonly pageNumber: number;
  readonly rotate: number;
  getViewport(params: { readonly scale: number; readonly rotation?: number }): PdfViewport;
  render(options: PdfRenderOptions): PdfRenderTask;
  renderTextLayer(container: HTMLElement, viewport: PdfViewport): PdfTextLayerTask;
  /** Plain text of the page in reading order (for full-document search). */
  getText(): Promise<string>;
  cleanup(): void;
}

/** Download progress reported while opening or streaming a PDF. */
export interface PdfLoadProgress {
  readonly loaded: number;
  readonly total: number;
}

/** An open PDF document; call `destroy()` when leaving the viewer to free worker memory. */
export interface PdfDocument {
  readonly numPages: number;
  getPage(pageNumber: number): Promise<PdfPage>;
  destroy(): Promise<void>;
}

/** Handle for an in-flight document load; supports progress reporting and cancellation. */
export interface PdfLoadingTask {
  readonly promise: Promise<PdfDocument>;
  onProgress?: (progress: PdfLoadProgress) => void;
  destroy(): Promise<void>;
}

/** Source passed to `PdfEngine.loadDocument`: URL, auth headers and optional `Range` tuning. */
export interface PdfDocumentSource {
  readonly url: string;
  /** Authorization / custom headers sent on initial and HTTP `Range` requests. */
  readonly httpHeaders?: Readonly<Record<string, string>>;
  readonly withCredentials?: boolean;
  /** Chunk size in bytes for HTTP `Range` streaming (PDF.js default is 65536). */
  readonly rangeChunkSize?: number;
}

/**
 * Narrow contract over `pdfjs-dist` (ADR-0078): tests replace it with `@testing/pdf-fake` and never
 * spawn a worker or touch canvas internals in jsdom.
 */
export interface PdfEngine {
  loadDocument(source: PdfDocumentSource): PdfLoadingTask;
  /** True when an error is a normal cancellation from `renderTask.cancel()` or `textLayer.cancel()`. */
  isCancelledError(error: unknown): boolean;
}

interface RawTextLayer {
  readonly textDivs: HTMLElement[];
  readonly textContentItemsStr: string[];
  render(): Promise<unknown>;
  cancel(): void;
}

interface RawPdfPage {
  readonly pageNumber: number;
  readonly rotate: number;
  getViewport(params: { scale: number; rotation?: number }): PageViewport;
  render(params: {
    canvas: HTMLCanvasElement | null;
    viewport: PageViewport;
    transform?: number[];
    background?: string;
  }): { readonly promise: Promise<void>; cancel(): void };
  streamTextContent(): ReadableStream;
  getTextContent(): Promise<{ items: ({ str: string; hasEOL: boolean } | { type: string })[] }>;
  cleanup(): boolean;
}

interface RawPdfDocument {
  readonly numPages: number;
  getPage(pageNumber: number): Promise<RawPdfPage>;
}

interface RawLoadingTask {
  readonly promise: Promise<RawPdfDocument>;
  onProgress: unknown;
  destroy(): Promise<void>;
}

interface RawDocumentInit {
  url: string;
  httpHeaders?: Readonly<Record<string, string>>;
  withCredentials?: boolean;
  rangeChunkSize?: number;
  cMapUrl: string;
  cMapPacked: boolean;
  standardFontDataUrl: string;
  useWasm: boolean;
  disableRange: boolean;
  disableStream: boolean;
}

/** Minimal structural subset of `pdfjs-dist` used by `createPdfEngine`. */
export interface PdfjsRuntime {
  readonly GlobalWorkerOptions: { workerSrc: string };
  readonly getDocument: (params: RawDocumentInit) => RawLoadingTask;
  readonly TextLayer: new (params: {
    textContentSource: ReadableStream;
    container: HTMLElement;
    viewport: PageViewport;
  }) => RawTextLayer;
  readonly RenderingCancelledException: abstract new (...args: never[]) => object;
  readonly AbortException: abstract new (...args: never[]) => object;
}

function adaptPage(rawPage: RawPdfPage, pdfjs: PdfjsRuntime): PdfPage {
  const viewports = new WeakMap<PdfViewport, PageViewport>();

  function resolveViewport(viewport: PdfViewport): PageViewport {
    return (
      viewports.get(viewport) ??
      rawPage.getViewport({ scale: viewport.scale, rotation: viewport.rotation })
    );
  }

  return {
    get pageNumber() {
      return rawPage.pageNumber;
    },
    get rotate() {
      return rawPage.rotate;
    },
    getViewport(params) {
      const raw = rawPage.getViewport(params);
      viewports.set(raw, raw);
      return raw;
    },
    render(options) {
      const task = rawPage.render({
        canvas: options.canvas,
        viewport: resolveViewport(options.viewport),
        transform: options.transform ? [...options.transform] : undefined,
        background: options.background,
      });
      return {
        promise: task.promise,
        cancel: () => {
          task.cancel();
        },
      };
    },
    renderTextLayer(container, viewport) {
      const layer = new pdfjs.TextLayer({
        textContentSource: rawPage.streamTextContent(),
        container,
        viewport: resolveViewport(viewport),
      });
      const promise = (async (): Promise<void> => {
        await layer.render();
      })();
      return {
        promise,
        get textDivs() {
          return layer.textDivs;
        },
        get textItems() {
          return layer.textContentItemsStr;
        },
        cancel: () => {
          layer.cancel();
        },
      };
    },
    async getText() {
      const content = await rawPage.getTextContent();
      let text = '';
      for (const item of content.items) {
        if ('str' in item) {
          text += item.str;
          if (item.hasEOL) text += '\n';
        }
      }
      return text;
    },
    cleanup() {
      rawPage.cleanup();
    },
  };
}

function adaptDocument(
  rawDocument: RawPdfDocument,
  rawTask: RawLoadingTask,
  pdfjs: PdfjsRuntime,
): PdfDocument {
  return {
    get numPages() {
      return rawDocument.numPages;
    },
    getPage(pageNumber) {
      return rawDocument.getPage(pageNumber).then((page) => adaptPage(page, pdfjs));
    },
    destroy() {
      return rawTask.destroy();
    },
  };
}

/** Configures self-hosted assets on a loaded `pdfjs-dist` module and wraps it in `PdfEngine`. */
export function createPdfEngine(pdfjs: PdfjsRuntime, baseUri: string): PdfEngine {
  const assets = pdfAssetUrls(baseUri);
  pdfjs.GlobalWorkerOptions.workerSrc = assets.workerSrc;

  return {
    loadDocument(source) {
      const rawTask = pdfjs.getDocument({
        url: source.url,
        httpHeaders: source.httpHeaders,
        withCredentials: source.withCredentials,
        rangeChunkSize: source.rangeChunkSize,
        cMapUrl: assets.cMapUrl,
        cMapPacked: true,
        standardFontDataUrl: assets.standardFontDataUrl,
        // Keep CSP free of 'wasm-unsafe-eval'; PDF.js falls back to JS decoders.
        useWasm: false,
        disableRange: false,
        disableStream: false,
      });

      let progressHandler: ((progress: PdfLoadProgress) => void) | undefined;
      rawTask.onProgress = (progress: OnProgressParameters) => {
        progressHandler?.({ loaded: progress.loaded, total: progress.total });
      };

      return {
        promise: rawTask.promise.then((doc) => adaptDocument(doc, rawTask, pdfjs)),
        get onProgress() {
          return progressHandler;
        },
        set onProgress(handler: ((progress: PdfLoadProgress) => void) | undefined) {
          progressHandler = handler;
        },
        destroy: () => rawTask.destroy(),
      };
    },
    isCancelledError(error) {
      if (error instanceof pdfjs.RenderingCancelledException) return true;
      if (error instanceof pdfjs.AbortException) return true;
      return (
        error instanceof Error &&
        (error.name === 'RenderingCancelledException' || error.name === 'AbortException')
      );
    },
  };
}

/**
 * The only dynamic `import('pdfjs-dist')` in the application (ADR-0078): keeps PDF.js in a lazy
 * chunk out of the initial bundle. A token so tests replace it with `@testing/pdf-fake`.
 */
export const PDF_IMPORTS = new InjectionToken<(baseUri: string) => Promise<PdfEngine>>(
  'PDF_IMPORTS',
  {
    providedIn: 'root',
    factory: () => (baseUri: string) =>
      import('pdfjs-dist').then((pdfjs) => createPdfEngine(pdfjs, baseUri)),
  },
);

/** Loads PDF.js once per page life with self-hosted worker and font assets; retries after a failure. */
@Injectable({ providedIn: 'root' })
export class PdfLoader {
  private readonly document = inject(DOCUMENT);
  private readonly importEngine = inject(PDF_IMPORTS);
  private pending: Promise<PdfEngine> | undefined;

  load(): Promise<PdfEngine> {
    this.pending ??= this.importEngine(this.document.baseURI).catch((error: unknown) => {
      this.pending = undefined;
      throw error;
    });
    return this.pending;
  }
}
