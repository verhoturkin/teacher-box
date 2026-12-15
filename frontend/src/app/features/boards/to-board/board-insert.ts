import { Injectable, InjectionToken, inject } from '@angular/core';
import { type PortalMediaKind, isAllowedEmbed } from '../editor/board-embeds';

/** How a material goes on a board: as a text element or as a picture of the formatted text. */
export type InsertMode = 'text' | 'image';

/** A material waiting for its board to open (a task, a draft of the AI). */
export interface MarkdownMaterial {
  readonly title: string;
  readonly markdown: string;
  readonly mode: InsertMode;
}

/**
 * Pages of a textbook (ADR-0033): pictures put in a row inside a frame named `title`. `pictures` are API
 * addresses the editor fetches with the user's token.
 */
export interface PagesMaterial {
  readonly title: string;
  readonly mode: 'pages';
  readonly pictures: readonly string[];
}

/**
 * A written assignment: a frame named `frame` («Дроби · 12.10.2026») with the task first — a text element or a
 * picture of the formatted text (`text`) — then its pictures (files, textbook pages) left to right.
 */
export interface AssignmentMaterial {
  readonly title: string;
  readonly markdown: string;
  readonly mode: 'assignment';
  readonly frame: string;
  readonly text: InsertMode;
  readonly pictures: readonly string[];
}

/** A PNG snippet (e.g. a cropped area of a PDF) ready to upload to a board or copy to the clipboard. */
export interface SnippetMaterial {
  readonly title: string;
  readonly blob: Blob;
}

/**
 * A PNG snippet already uploaded to the board's files: `picture` is its `/api/boards/{id}/files/{fileId}`
 * address, `fileId` is the Excalidraw file id. Never stores base64 in `localStorage`.
 */
export interface PictureMaterial {
  readonly title: string;
  readonly mode: 'picture';
  readonly picture: string;
  readonly fileId: string;
}

/**
 * An embedded audio or video material (ADR-0079): `url` is a canonical portal media path
 * (`/media/textbooks/<uuid>?kind=audio|video`) or an allowlisted video host URL.
 */
export interface EmbedMaterial {
  readonly title: string;
  readonly mode: 'embed';
  readonly url: string;
  readonly mediaKind?: PortalMediaKind;
}

export type BoardMaterial =
  MarkdownMaterial | PagesMaterial | AssignmentMaterial | PictureMaterial | EmbedMaterial;

type StoredMaterial = BoardMaterial & { readonly at: number };

/** The part of a `BroadcastChannel` used for live inserts (tests pass a fake). */
export interface InsertChannel {
  postMessage(message: unknown): void;
  close(): void;
  addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
}

/** Opens a BroadcastChannel when the browser supports it; `null` otherwise. */
export const INSERT_CHANNEL = new InjectionToken<(name: string) => InsertChannel | null>(
  'INSERT_CHANNEL',
  {
    providedIn: 'root',
    factory: () => (name) =>
      typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name),
  },
);

const PREFIX = 'tb.board-insert.';
/** BroadcastChannel name shared between portal tabs of the same origin. */
export const BOARD_INSERT_CHANNEL = 'tb.board-insert';
/** A material not picked up by then (the tab did not open) is forgotten. */
export const INSERT_TTL_MS = 2 * 60 * 1000;
/** How long to wait for an already open board tab to acknowledge a live insert. */
export const LIVE_INSERT_TIMEOUT_MS = 150;

/**
 * Hands a material from «На доску» to the board editor: either live over `BroadcastChannel` to an already
 * open tab, or via `localStorage` for a short while when opening a new tab (taken once).
 */
@Injectable({ providedIn: 'root' })
export class BoardInsert {
  private readonly openChannel = inject(INSERT_CHANNEL);

  put(boardId: string, material: BoardMaterial, now = Date.now()): void {
    try {
      localStorage.setItem(PREFIX + boardId, JSON.stringify({ ...material, at: now }));
    } catch {
      // Without storage the board opens without the material.
    }
  }

  /** The material for this board, once; `null` when there is none or it is too old. */
  take(boardId: string, now = Date.now()): BoardMaterial | null {
    try {
      const text = localStorage.getItem(PREFIX + boardId);
      localStorage.removeItem(PREFIX + boardId);
      if (text === null) return null;
      const stored: unknown = JSON.parse(text);
      if (!isStoredMaterial(stored) || now - stored.at > INSERT_TTL_MS) return null;
      return cleanMaterial(stored);
    } catch {
      return null;
    }
  }

  /**
   * Tries to deliver a material to an already open tab of `boardId` via `BroadcastChannel`.
   * Pings first and addresses only the first responding tab so duplicate tabs never double-insert.
   * @returns `true` if an open tab acknowledged the insert, `false` otherwise.
   */
  deliver(
    boardId: string,
    material: BoardMaterial,
    timeoutMs = LIVE_INSERT_TIMEOUT_MS,
  ): Promise<boolean> {
    const channel = this.tryOpenChannel();
    if (channel === null) return Promise.resolve(false);
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      let chosenTab: string | null = null;
      let settled = false;
      const finish = (delivered: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        channel.removeEventListener('message', onMessage);
        channel.close();
        resolve(delivered);
      };
      const onMessage = (event: { readonly data: unknown }): void => {
        if (!isRecord(event.data)) return;
        const msg = event.data;
        if (msg['id'] !== id || msg['boardId'] !== boardId) return;
        if (msg['type'] === 'pong' && typeof msg['tabId'] === 'string' && chosenTab === null) {
          chosenTab = msg['tabId'];
          try {
            channel.postMessage({ type: 'insert', id, boardId, tabId: chosenTab, material });
          } catch {
            finish(false);
          }
        } else if (msg['type'] === 'ack') {
          finish(true);
        }
      };
      channel.addEventListener('message', onMessage);
      const timer = setTimeout(() => {
        finish(false);
      }, timeoutMs);
      try {
        channel.postMessage({ type: 'ping', id, boardId });
      } catch {
        finish(false);
      }
    });
  }

  /**
   * Listens for live inserts targeting `boardId` on `BroadcastChannel`.
   * @returns a teardown function that closes the listener.
   */
  listen(boardId: string, onMaterial: (material: BoardMaterial) => void): () => void {
    const channel = this.tryOpenChannel();
    if (channel === null) return () => undefined;
    const tabId = crypto.randomUUID();
    const onMessage = (event: { readonly data: unknown }): void => {
      if (!isRecord(event.data)) return;
      const msg = event.data;
      if (msg['boardId'] !== boardId || typeof msg['id'] !== 'string') return;
      if (msg['type'] === 'ping') {
        try {
          channel.postMessage({ type: 'pong', id: msg['id'], boardId, tabId });
        } catch {
          // Ignore channel write failures.
        }
      } else if (
        msg['type'] === 'insert' &&
        msg['tabId'] === tabId &&
        isBoardMaterial(msg['material'])
      ) {
        try {
          channel.postMessage({ type: 'ack', id: msg['id'], boardId });
        } catch {
          // Ignore channel write failures.
        }
        onMaterial(cleanMaterial(msg['material']));
      }
    };
    channel.addEventListener('message', onMessage);
    return () => {
      channel.removeEventListener('message', onMessage);
      channel.close();
    };
  }

  private tryOpenChannel(): InsertChannel | null {
    try {
      return this.openChannel(BOARD_INSERT_CHANNEL);
    } catch {
      return null;
    }
  }
}

function cleanMaterial(material: BoardMaterial): BoardMaterial {
  switch (material.mode) {
    case 'pages':
      return { title: material.title, mode: 'pages', pictures: material.pictures };
    case 'picture':
      return {
        title: material.title,
        mode: 'picture',
        picture: material.picture,
        fileId: material.fileId,
      };
    case 'embed':
      return {
        title: material.title,
        mode: 'embed',
        url: material.url,
        ...(material.mediaKind === undefined ? {} : { mediaKind: material.mediaKind }),
      };
    case 'assignment':
      return {
        title: material.title,
        markdown: material.markdown,
        mode: 'assignment',
        frame: material.frame,
        text: material.text,
        pictures: material.pictures,
      };
    default:
      return { title: material.title, markdown: material.markdown, mode: material.mode };
  }
}

function isStoredMaterial(value: unknown): value is StoredMaterial {
  return isRecord(value) && typeof value['at'] === 'number' && isBoardMaterial(value);
}

function isBoardMaterial(value: unknown): value is BoardMaterial {
  if (!isRecord(value) || typeof value['title'] !== 'string') return false;
  if (value['mode'] === 'pages') {
    return apiPictures(value['pictures']);
  }
  if (value['mode'] === 'picture') {
    return (
      typeof value['picture'] === 'string' &&
      value['picture'].startsWith('/api/') &&
      typeof value['fileId'] === 'string' &&
      value['fileId'].length > 0
    );
  }
  if (value['mode'] === 'embed') {
    const origin = typeof location === 'undefined' ? undefined : location.origin;
    return (
      typeof value['url'] === 'string' &&
      isAllowedEmbed(value['url'], origin) &&
      (value['mediaKind'] === undefined ||
        value['mediaKind'] === 'audio' ||
        value['mediaKind'] === 'video')
    );
  }
  if (typeof value['markdown'] !== 'string') return false;
  if (value['mode'] === 'assignment') {
    return (
      typeof value['frame'] === 'string' &&
      isInsertMode(value['text']) &&
      apiPictures(value['pictures'])
    );
  }
  return isInsertMode(value['mode']);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isInsertMode(value: unknown): value is InsertMode {
  return value === 'text' || value === 'image';
}

/** Pictures are fetched with the user's token: only addresses of the portal's API. */
function apiPictures(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every((picture) => typeof picture === 'string' && picture.startsWith('/api/'))
  );
}
