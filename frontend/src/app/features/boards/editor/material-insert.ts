import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform';
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { BinaryFileData, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import {
  BoardClipboard,
  PICTURE_SCALE,
  materialHtml,
  materialText,
} from '../to-board/board-clipboard';
import {
  AssignmentMaterial,
  BoardMaterial,
  EmbedMaterial,
  MarkdownMaterial,
  PictureMaterial,
} from '../to-board/board-insert';
import { parseBoardEmbed } from './board-embeds';
import type { ExcalidrawModules } from './excalidraw-loader';
import type { SceneAccess } from './board-sync';
import { binaryFile } from './excalidraw-data';

/** Width of an inserted text, scene pixels. */
export const TEXT_WIDTH = 480;
/** Excalidraw's default text font (`DEFAULT_FONT_SIZE = 20`, `DEFAULT_FONT_FAMILY = Excalifont`). */
const EXCALIDRAW_FONT_SPEC = '20px Excalifont';
const EXCALIDRAW_TEXT_FONT = '20px Excalifont, Xiaolai, "Segoe UI Emoji"';
/** Fallback width multiplier when the hand-drawn font could not be loaded before measuring. */
export const FALLBACK_WIDTH_SCALE = 1.25;
/** Page pictures come at 150 dpi: half of it makes an A4 page about 620 scene pixels wide. */
export const PAGE_SCALE = 2;
/** Between the pages in the row and between the pages and the frame, scene pixels. */
export const PAGE_GAP = 24;
export const FRAME_PADDING = 40;
/** Between the drawing and the frame of new pages, scene pixels. */
export const BESIDE_GAP = 80;
/** Default dimensions of inserted embeddable players, scene pixels. */
export const EMBED_VIDEO_WIDTH = 560;
export const EMBED_VIDEO_HEIGHT = 315;
export const EMBED_AUDIO_WIDTH = 420;
export const EMBED_AUDIO_HEIGHT = 120;

/** The scene, and scrolling to new pages and waiting for the initial data when the editor can. */
export type InsertAccess = SceneAccess &
  Partial<Pick<ExcalidrawImperativeAPI, 'scrollToContent' | 'onChange'>>;

/** Fetches a page picture by its API address (with the user's token). */
export type PictureSource = (url: string) => Promise<Blob>;

/** The scene point at the centre of what the user sees. */
export function viewportCentre(appState: {
  readonly scrollX: number;
  readonly scrollY: number;
  readonly zoom: { readonly value: number };
  readonly width: number;
  readonly height: number;
}): {
  readonly x: number;
  readonly y: number;
} {
  const zoom = appState.zoom.value;
  return {
    x: appState.width / 2 / zoom - appState.scrollX,
    y: appState.height / 2 / zoom - appState.scrollY,
  };
}

/**
 * Resolves once the editor has loaded its initial data. Excalidraw hands out its API before that, and the
 * loaded drawing replaces whatever was put on the scene meanwhile (a text came at once and was lost).
 */
export function sceneLoaded(access: InsertAccess): Promise<void> {
  const subscribe = access.onChange;
  if (!access.getAppState().isLoading || subscribe === undefined) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const stop = subscribe((_elements, appState) => {
      if (!appState.isLoading) {
        stop();
        resolve();
      }
    });
  });
}

/**
 * Puts a material at the centre of the view: a task or a draft as a text element or as a picture of the
 * formatted text; pages of a textbook as pictures in a row inside a frame (ADR-0033); a written assignment as its
 * text and then its pictures in a row inside a frame. It is saved like any change.
 */
export async function insertMaterial(
  access: InsertAccess,
  modules: Pick<ExcalidrawModules, 'convertToExcalidrawElements'>,
  material: BoardMaterial,
  clipboard: Pick<BoardClipboard, 'picture'>,
  pictures: PictureSource,
): Promise<void> {
  await sceneLoaded(access);
  const centre = viewportCentre(access.getAppState());
  const added =
    material.mode === 'embed'
      ? embedElements(access, modules, material, centre)
      : modules.convertToExcalidrawElements(
          material.mode === 'pages'
            ? rowInFrame(
                access,
                material.title,
                await pictureBlocks(access, material, pictures),
                centre,
              )
            : material.mode === 'picture'
              ? [await pictureSkeleton(access, material, centre, pictures)]
              : material.mode === 'assignment'
                ? rowInFrame(
                    access,
                    material.frame,
                    [
                      await taskBlock(access, modules, material, clipboard),
                      ...(await pictureBlocks(access, material, pictures)),
                    ],
                    centre,
                  )
                : [await markdownSkeleton(access, material, centre, clipboard)],
        );
  access.updateScene({
    elements: [...access.getSceneElementsIncludingDeleted(), ...added],
    captureUpdate: 'IMMEDIATELY',
  });
  if (material.mode !== 'text' && material.mode !== 'image') {
    // the pages may lie outside the view: show them
    access.scrollToContent?.(added, { fitToContent: true, animate: true });
  }
}

/**
 * An embedded audio or video player (ADR-0079): beside existing elements, or centred on an empty
 * board. Built via `convertToExcalidrawElements` from a transparent rectangle so all base Excalidraw
 * fields (`seed`, `version`, `index`, …) are populated consistently.
 */
function embedElements(
  access: SceneAccess,
  modules: Pick<ExcalidrawModules, 'convertToExcalidrawElements'>,
  material: EmbedMaterial,
  centre: { x: number; y: number },
): OrderedExcalidrawElement[] {
  const { width, height } = embedDimensions(material);
  const drawing = drawingBounds(access);
  const x = drawing === null ? centre.x - width / 2 : drawing.right + BESIDE_GAP;
  const y = drawing === null ? centre.y - height / 2 : drawing.top;
  const [rect] = modules.convertToExcalidrawElements([
    {
      type: 'rectangle',
      x,
      y,
      width,
      height,
      strokeColor: 'transparent',
      backgroundColor: 'transparent',
      link: material.url,
    },
  ]);
  if (rect?.type !== 'rectangle') return [];
  return [{ ...rect, type: 'embeddable' }];
}

function embedDimensions(material: EmbedMaterial): {
  readonly width: number;
  readonly height: number;
} {
  const origin = typeof location === 'undefined' ? undefined : location.origin;
  const parsed = parseBoardEmbed(material.url, origin);
  const isAudio =
    material.mediaKind === 'audio' ||
    (material.mediaKind === undefined &&
      parsed?.kind === 'portal-media' &&
      parsed.mediaKind === 'audio');
  return isAudio
    ? { width: EMBED_AUDIO_WIDTH, height: EMBED_AUDIO_HEIGHT }
    : { width: EMBED_VIDEO_WIDTH, height: EMBED_VIDEO_HEIGHT };
}

async function markdownSkeleton(
  access: SceneAccess,
  material: MarkdownMaterial,
  centre: { x: number; y: number },
  clipboard: Pick<BoardClipboard, 'picture'>,
): Promise<ExcalidrawElementSkeleton> {
  if (material.mode === 'text') {
    const text = materialText(material.title, material.markdown);
    await loadTextFont(text);
    return {
      type: 'text',
      x: centre.x - TEXT_WIDTH / 2,
      y: centre.y,
      text,
    };
  }
  const block = await textPicture(access, material, clipboard);
  return block.place(centre.x - block.width / 2, centre.y - block.height / 2, 'material');
}

/** A PNG snippet already uploaded to the board: beside existing elements, or centred on an empty board. */
async function pictureSkeleton(
  access: SceneAccess,
  material: PictureMaterial,
  centre: { x: number; y: number },
  pictures: PictureSource,
): Promise<ExcalidrawElementSkeleton> {
  const blob = await pictures(material.picture);
  const file = await binaryFile(material.fileId, blob);
  const size = await imageSize(file.dataURL);
  access.addFiles([file]);
  const width = size.width / PICTURE_SCALE;
  const height = size.height / PICTURE_SCALE;
  const drawing = drawingBounds(access);
  const x = drawing === null ? centre.x - width / 2 : drawing.right + BESIDE_GAP;
  const y = drawing === null ? centre.y - height / 2 : drawing.top;
  return imageBlock(file.id, width, height).place(x, y, material.fileId);
}

/** What goes in a row inside a frame: its size and the element it becomes at a place. */
interface Block {
  readonly width: number;
  readonly height: number;
  place(x: number, y: number, id: string): ExcalidrawElementSkeleton;
}

/** The picture of the formatted text of a material. */
async function textPicture(
  access: SceneAccess,
  material: { readonly title: string; readonly markdown: string },
  clipboard: Pick<BoardClipboard, 'picture'>,
): Promise<Block> {
  const picture = await clipboard.picture(materialHtml(material.title, material.markdown));
  const file = await binaryFile(crypto.randomUUID(), picture);
  const size = await imageSize(file.dataURL);
  access.addFiles([file]);
  return imageBlock(file.id, size.width / PICTURE_SCALE, size.height / PICTURE_SCALE);
}

/**
 * The task of an assignment: a picture of its formatted text, or a text element — measured after loading
 * Excalidraw's hand-drawn font so Cyrillic glyphs do not clip at the frame's right border.
 */
async function taskBlock(
  access: SceneAccess,
  modules: Pick<ExcalidrawModules, 'convertToExcalidrawElements'>,
  material: AssignmentMaterial,
  clipboard: Pick<BoardClipboard, 'picture'>,
): Promise<Block> {
  if (material.text === 'image') {
    return textPicture(access, material, clipboard);
  }
  const text = materialText(material.title, material.markdown);
  const font = await loadTextFont(text);
  const [measured] = modules.convertToExcalidrawElements([{ type: 'text', x: 0, y: 0, text }]);
  const baseWidth = measured?.width ?? TEXT_WIDTH;
  const scaledWidth =
    font.available && !font.ready ? Math.ceil(baseWidth * FALLBACK_WIDTH_SCALE) : baseWidth;
  return {
    width: Math.max(scaledWidth, font.available ? canvasTextWidth(text) : 0),
    height: measured?.height ?? 0,
    place: (x, y, id) => ({ type: 'text', id, x, y, text }),
  };
}

/**
 * Ensures Excalidraw's hand-drawn font subsets (e.g. Cyrillic) are loaded before measuring text;
 * otherwise canvas measures with a narrower system font and the frame clips once Excalifont loads.
 */
async function loadTextFont(text: string): Promise<{ available: boolean; ready: boolean }> {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts) return { available: false, ready: false };
  if (text.trim() === '') return { available: true, ready: true };
  try {
    const loaded = await fonts.load(EXCALIDRAW_FONT_SPEC, text);
    return { available: true, ready: loaded.length > 0 };
  } catch {
    return { available: true, ready: false };
  }
}

/** Visual width of the longest line including any right glyph overhang past the advance width. */
function canvasTextWidth(text: string): number {
  if (typeof document === 'undefined') return 0;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return 0;
  context.font = EXCALIDRAW_TEXT_FONT;
  let max = 0;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const metrics = context.measureText(line || ' ');
    const left = Math.min(0, metrics.actualBoundingBoxLeft);
    const right = metrics.actualBoundingBoxRight;
    max = Math.max(max, metrics.width, right - left);
  }
  return Math.ceil(max);
}

/** Pictures fetched by their API addresses, at half their size (150 dpi pages). */
async function pictureBlocks(
  access: SceneAccess,
  material: { readonly pictures: readonly string[] },
  pictures: PictureSource,
): Promise<Block[]> {
  const files = await Promise.all(
    material.pictures.map(async (url) => binaryFile(crypto.randomUUID(), await pictures(url))),
  );
  const sizes = await Promise.all(files.map((file) => imageSize(file.dataURL)));
  access.addFiles(files);
  return files.map((file, index) =>
    imageBlock(
      file.id,
      (sizes[index]?.width ?? 0) / PAGE_SCALE,
      (sizes[index]?.height ?? 0) / PAGE_SCALE,
    ),
  );
}

/** Locks inserted images by default so the eraser leaves them intact while keeping frames/text editable. */
function imageBlock(fileId: BinaryFileData['id'], width: number, height: number): Block {
  return {
    width,
    height,
    place: (x, y, id) => ({ type: 'image', id, x, y, width, height, fileId, locked: true }),
  };
}

/**
 * The blocks left to right, tops aligned, inside a frame named `name`: to the right of the drawing, or centred on
 * the view of an empty board.
 */
function rowInFrame(
  access: SceneAccess,
  name: string,
  blocks: readonly Block[],
  centre: { x: number; y: number },
): ExcalidrawElementSkeleton[] {
  const rowWidth =
    blocks.reduce((sum, block) => sum + block.width, 0) + PAGE_GAP * Math.max(0, blocks.length - 1);
  const rowHeight = Math.max(0, ...blocks.map((block) => block.height));
  const drawing = drawingBounds(access);
  // to the right of everything, tops at the drawing's top; an empty board — at the centre of the view
  const left =
    drawing === null ? centre.x - rowWidth / 2 : drawing.right + BESIDE_GAP + FRAME_PADDING;
  const top = drawing === null ? centre.y - rowHeight / 2 : drawing.top + FRAME_PADDING;
  let x = left;
  const placed = blocks.map((block, index) => {
    const element = block.place(x, top, `page-${String(index)}`);
    x += block.width + PAGE_GAP;
    return element;
  });
  return [
    ...placed,
    {
      type: 'frame',
      children: placed.map((_element, index) => `page-${String(index)}`),
      name,
      x: left - FRAME_PADDING,
      y: top - FRAME_PADDING,
      width: rowWidth + 2 * FRAME_PADDING,
      height: rowHeight + 2 * FRAME_PADDING,
    },
  ];
}

/** The right and top edges of what is on the board; `null` when it is empty. */
function drawingBounds(access: SceneAccess): { right: number; top: number } | null {
  let right = -Infinity;
  let top = Infinity;
  for (const element of access.getSceneElementsIncludingDeleted()) {
    if (element.isDeleted || !Number.isFinite(element.x) || !Number.isFinite(element.y)) continue;
    const width = Number.isFinite(element.width) ? element.width : 0;
    const height = Number.isFinite(element.height) ? element.height : 0;
    right = Math.max(right, element.x, element.x + width);
    top = Math.min(top, element.y, element.y + height);
  }
  return right === -Infinity ? null : { right, top };
}

async function imageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return { width: image.naturalWidth, height: image.naturalHeight };
}
