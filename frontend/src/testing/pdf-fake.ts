import type {
  PdfDocument,
  PdfDocumentSource,
  PdfEngine,
  PdfLoadingTask,
  PdfPage,
  PdfRenderOptions,
  PdfViewport,
} from '@features/textbooks/viewer/pdf-loader';

/** Geometry and text of one fake PDF page. */
export interface FakePdfPageSpec {
  readonly width?: number;
  readonly height?: number;
  readonly rotate?: number;
  readonly text?: string;
}

/** Recorded canvas render call on the fake PDF engine. */
export interface FakePdfRenderCall {
  readonly pageNumber: number;
  readonly viewport: PdfViewport;
  readonly transform?: readonly [number, number, number, number, number, number];
  readonly background?: string;
  readonly canvas: HTMLCanvasElement;
  cancelled: boolean;
}

/** Recorded text-layer render call on the fake PDF engine. */
export interface FakePdfTextLayerCall {
  readonly pageNumber: number;
  readonly viewport: PdfViewport;
  readonly container: HTMLElement;
  cancelled: boolean;
}

/** What the fake PDF engine received: opened sources, renders, text layers, cleanups and destroys. */
export interface FakePdf {
  readonly engine: PdfEngine;
  readonly sources: PdfDocumentSource[];
  readonly renders: FakePdfRenderCall[];
  readonly textLayers: FakePdfTextLayerCall[];
  readonly cleanedPages: number[];
  destroyedDocuments: number;
  destroyedTasks: number;
}

const DEFAULT_WIDTH = 595;
const DEFAULT_HEIGHT = 842;

function normalizeSpecs(pages: readonly FakePdfPageSpec[] | number): readonly FakePdfPageSpec[] {
  if (typeof pages === 'number') {
    return Array.from({ length: pages }, (_, index) => ({ text: `Page ${String(index + 1)}` }));
  }
  return pages;
}

/**
 * In-memory replacement for `PdfEngine` in Vitest (ADR-0078): records document loads, canvas renders
 * and text layers without starting a worker or real canvas rendering in jsdom.
 */
export function fakePdf(pages: readonly FakePdfPageSpec[] | number = 2): FakePdf {
  const specs = normalizeSpecs(pages);
  const fake: FakePdf = {
    sources: [],
    renders: [],
    textLayers: [],
    cleanedPages: [],
    destroyedDocuments: 0,
    destroyedTasks: 0,
    engine: {
      loadDocument(source) {
        fake.sources.push(source);
        const document: PdfDocument = {
          numPages: specs.length,
          getPage(pageNumber) {
            const spec = specs[pageNumber - 1];
            if (!spec) {
              return Promise.reject(new Error(`Page ${String(pageNumber)} out of range`));
            }
            return Promise.resolve(createFakePage(pageNumber, spec, fake));
          },
          destroy() {
            fake.destroyedDocuments++;
            return Promise.resolve();
          },
        };
        const task: PdfLoadingTask = {
          promise: Promise.resolve(document),
          destroy() {
            fake.destroyedTasks++;
            return Promise.resolve();
          },
        };
        return task;
      },
      isCancelledError(error) {
        return (
          error instanceof Error &&
          (error.name === 'RenderingCancelledException' || error.name === 'AbortException')
        );
      },
    },
  };
  return fake;
}

function createFakePage(pageNumber: number, spec: FakePdfPageSpec, fake: FakePdf): PdfPage {
  const baseWidth = spec.width ?? DEFAULT_WIDTH;
  const baseHeight = spec.height ?? DEFAULT_HEIGHT;
  const baseRotate = spec.rotate ?? 0;
  const text = spec.text ?? `Page ${String(pageNumber)}`;

  return {
    pageNumber,
    rotate: baseRotate,
    getViewport({ scale, rotation = baseRotate }) {
      const swapped = ((rotation % 180) + 180) % 180 === 90;
      return {
        width: (swapped ? baseHeight : baseWidth) * scale,
        height: (swapped ? baseWidth : baseHeight) * scale,
        scale,
        rotation,
      };
    },
    render(options: PdfRenderOptions) {
      const call: FakePdfRenderCall = {
        pageNumber,
        viewport: options.viewport,
        transform: options.transform,
        background: options.background,
        canvas: options.canvas,
        cancelled: false,
      };
      fake.renders.push(call);
      return {
        promise: Promise.resolve(),
        cancel() {
          call.cancelled = true;
        },
      };
    },
    renderTextLayer(container, viewport) {
      const call: FakePdfTextLayerCall = {
        pageNumber,
        viewport,
        container,
        cancelled: false,
      };
      fake.textLayers.push(call);
      const lines = text.split('\n').filter((line) => line.length > 0);
      const textDivs: HTMLElement[] = [];
      container.replaceChildren();
      for (const line of lines) {
        const span = container.ownerDocument.createElement('span');
        span.textContent = line;
        container.append(span);
        textDivs.push(span);
      }
      return {
        promise: Promise.resolve(),
        textDivs,
        textItems: lines,
        cancel() {
          call.cancelled = true;
        },
      };
    },
    getText() {
      return Promise.resolve(text);
    },
    cleanup() {
      fake.cleanedPages.push(pageNumber);
    },
  };
}
