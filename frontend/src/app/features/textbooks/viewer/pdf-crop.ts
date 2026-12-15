import type { PdfPage } from './pdf-loader';

/** PDF points per inch (ISO 32000). */
export const PDF_POINTS_PER_INCH = 72;
/** Default target resolution for cropped PNG snippets: crisp on boards without huge payloads. */
export const DEFAULT_CROP_DPI = 150;
/** Hard upper bound on output canvas width/height in pixels to protect browser memory. */
export const MAX_CROP_DIMENSION = 2400;

/** Selection rectangle normalized to `[0, 1]` relative to the rendered PDF page sheet. */
export interface NormalizedCropRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Computed offscreen canvas geometry and PDF.js viewport scale for a cropped page region. */
export interface PdfCropGeometry {
  readonly scale: number;
  readonly width: number;
  readonly height: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

/** Optional overrides for `renderPdfCrop` (resolution, cap, and test hooks). */
export interface PdfCropOptions {
  readonly dpi?: number;
  readonly maxDimension?: number;
  readonly createCanvas?: () => HTMLCanvasElement;
  readonly toBlob?: (canvas: HTMLCanvasElement) => Promise<Blob>;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Computes the offscreen canvas size, scale and translation offset for a normalized crop rectangle. */
export function computeCropGeometry(
  baseWidth: number,
  baseHeight: number,
  rect: NormalizedCropRect,
  options: Pick<PdfCropOptions, 'dpi' | 'maxDimension'> = {},
): PdfCropGeometry {
  const dpi = options.dpi ?? DEFAULT_CROP_DPI;
  const maxDimension = options.maxDimension ?? MAX_CROP_DIMENSION;

  const x = clamp01(rect.x);
  const y = clamp01(rect.y);
  const right = clamp01(x + Math.max(0, rect.width));
  const bottom = clamp01(y + Math.max(0, rect.height));
  const normWidth = right - x;
  const normHeight = bottom - y;

  if (baseWidth <= 0 || baseHeight <= 0 || normWidth <= 0 || normHeight <= 0) {
    throw new Error('Empty crop region');
  }

  const targetScale = dpi / PDF_POINTS_PER_INCH;
  const rawWidth = baseWidth * normWidth * targetScale;
  const rawHeight = baseHeight * normHeight * targetScale;
  const largest = Math.max(rawWidth, rawHeight);
  const scale = largest > maxDimension ? targetScale * (maxDimension / largest) : targetScale;

  const fullWidth = baseWidth * scale;
  const fullHeight = baseHeight * scale;
  const offsetX = Math.floor(fullWidth * x);
  const offsetY = Math.floor(fullHeight * y);
  const width = Math.max(1, Math.min(maxDimension, Math.round(fullWidth * normWidth)));
  const height = Math.max(1, Math.min(maxDimension, Math.round(fullHeight * normHeight)));

  return { scale, width, height, offsetX, offsetY };
}

/** Encodes a canvas into a PNG `Blob`. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('Failed to encode PNG snippet'));
      } else {
        resolve(blob);
      }
    }, 'image/png');
  });
}

/**
 * Renders only the cropped rectangle of a PDF page onto an offscreen canvas using a PDF.js
 * translation `transform` and returns it as a PNG `Blob` (497.3).
 */
export async function renderPdfCrop(
  page: PdfPage,
  rect: NormalizedCropRect,
  options: PdfCropOptions = {},
): Promise<Blob> {
  const baseViewport = page.getViewport({ scale: 1 });
  const geometry = computeCropGeometry(baseViewport.width, baseViewport.height, rect, options);
  const viewport = page.getViewport({ scale: geometry.scale });

  const canvas = options.createCanvas ? options.createCanvas() : document.createElement('canvas');
  canvas.width = geometry.width;
  canvas.height = geometry.height;

  const task = page.render({
    canvas,
    viewport,
    transform: [1, 0, 0, 1, -geometry.offsetX, -geometry.offsetY],
    background: 'white',
  });
  await task.promise;

  const encode = options.toBlob ?? canvasToPngBlob;
  return encode(canvas);
}
