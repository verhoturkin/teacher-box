import { fakePdf } from '@testing/pdf-fake';
import {
  DEFAULT_CROP_DPI,
  MAX_CROP_DIMENSION,
  PDF_POINTS_PER_INCH,
  canvasToPngBlob,
  computeCropGeometry,
  renderPdfCrop,
} from './pdf-crop';

describe('pdf-crop', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('computeCropGeometry', () => {
    it('computes 150 dpi scale, canvas size and translation offsets for a sub-region', () => {
      const geometry = computeCropGeometry(600, 800, {
        x: 0.25,
        y: 0.5,
        width: 0.5,
        height: 0.25,
      });

      const expectedScale = DEFAULT_CROP_DPI / PDF_POINTS_PER_INCH;
      expect(geometry.scale).toBeCloseTo(expectedScale, 6);
      expect(geometry.width).toBe(Math.round(600 * 0.5 * expectedScale));
      expect(geometry.height).toBe(Math.round(800 * 0.25 * expectedScale));
      expect(geometry.offsetX).toBe(Math.floor(600 * expectedScale * 0.25));
      expect(geometry.offsetY).toBe(Math.floor(800 * expectedScale * 0.5));
    });

    it('clamps output dimensions to maxDimension while preserving aspect ratio', () => {
      const geometry = computeCropGeometry(
        2000,
        1000,
        { x: 0.1, y: 0.2, width: 0.8, height: 0.8 },
        { dpi: 300, maxDimension: 1200 },
      );

      expect(geometry.width).toBe(1200);
      expect(geometry.height).toBe(600);
      expect(geometry.width).toBeLessThanOrEqual(MAX_CROP_DIMENSION);
      expect(geometry.offsetX).toBe(Math.floor(2000 * geometry.scale * 0.1));
      expect(geometry.offsetY).toBe(Math.floor(1000 * geometry.scale * 0.2));
    });

    it('clamps out-of-range coordinates into [0, 1]', () => {
      const geometry = computeCropGeometry(
        500,
        500,
        { x: -0.2, y: 0.5, width: 0.5, height: 0.8 },
        { dpi: 72 },
      );

      expect(geometry.offsetX).toBe(0);
      expect(geometry.offsetY).toBe(250);
      expect(geometry.width).toBe(250);
      expect(geometry.height).toBe(250);
    });

    it('throws on empty or invalid crop regions', () => {
      expect(() =>
        computeCropGeometry(600, 800, { x: 0.2, y: 0.2, width: 0, height: 0.5 }),
      ).toThrow('Empty crop region');
      expect(() =>
        computeCropGeometry(600, 800, { x: 0.2, y: 0.2, width: 0.5, height: -0.1 }),
      ).toThrow('Empty crop region');
      expect(() =>
        computeCropGeometry(0, 800, { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }),
      ).toThrow('Empty crop region');
      expect(() =>
        computeCropGeometry(600, 800, { x: Number.NaN, y: 0, width: 0, height: 0.5 }),
      ).toThrow('Empty crop region');
    });
  });

  describe('canvasToPngBlob', () => {
    it('resolves with the PNG blob from canvas.toBlob', async () => {
      const expected = new Blob(['png-bytes'], { type: 'image/png' });
      const canvas = document.createElement('canvas');
      vi.spyOn(canvas, 'toBlob').mockImplementation((cb) => {
        cb(expected);
      });

      await expect(canvasToPngBlob(canvas)).resolves.toBe(expected);
    });

    it('rejects when canvas.toBlob yields null', async () => {
      const canvas = document.createElement('canvas');
      vi.spyOn(canvas, 'toBlob').mockImplementation((cb) => {
        cb(null);
      });

      await expect(canvasToPngBlob(canvas)).rejects.toThrow('Failed to encode PNG snippet');
    });
  });

  describe('renderPdfCrop', () => {
    it('renders the cropped area via page.render translation transform and returns a PNG blob', async () => {
      const fake = fakePdf([{ width: 600, height: 800 }]);
      const doc = await fake.engine.loadDocument({ url: '/doc.pdf' }).promise;
      const page = await doc.getPage(1);
      const png = new Blob(['cropped'], { type: 'image/png' });
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
        cb(png);
      });

      const result = await renderPdfCrop(page, { x: 0.2, y: 0.25, width: 0.5, height: 0.5 });

      expect(result).toBe(png);
      expect(fake.renders).toHaveLength(1);
      const call = fake.renders[0]!;
      const scale = DEFAULT_CROP_DPI / PDF_POINTS_PER_INCH;
      expect(call.viewport.scale).toBeCloseTo(scale, 6);
      expect(call.canvas.width).toBe(Math.round(600 * 0.5 * scale));
      expect(call.canvas.height).toBe(Math.round(800 * 0.5 * scale));
      expect(call.transform).toEqual([
        1,
        0,
        0,
        1,
        -Math.floor(600 * scale * 0.2),
        -Math.floor(800 * scale * 0.25),
      ]);
      expect(call.background).toBe('white');
    });

    it('uses custom createCanvas and toBlob hooks when provided', async () => {
      const fake = fakePdf([{ width: 400, height: 400 }]);
      const doc = await fake.engine.loadDocument({ url: '/doc.pdf' }).promise;
      const page = await doc.getPage(1);
      const customCanvas = document.createElement('canvas');
      const png = new Blob(['custom'], { type: 'image/png' });
      const toBlob = vi.fn(() => Promise.resolve(png));

      const result = await renderPdfCrop(
        page,
        { x: 0, y: 0, width: 0.5, height: 0.5 },
        { dpi: 72, createCanvas: () => customCanvas, toBlob },
      );

      expect(result).toBe(png);
      expect(fake.renders[0]?.canvas).toBe(customCanvas);
      expect(customCanvas.width).toBe(200);
      expect(customCanvas.height).toBe(200);
      expect(toBlob).toHaveBeenCalledWith(customCanvas);
    });
  });
});
