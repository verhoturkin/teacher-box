import { VideoProvider, embedUrl, parseVideoLink } from '@shared/media/video-embed';
import { T } from '../i18n/texts';

/** Media type hint encoded in a canonical portal media embed link (ADR-0079). */
export type PortalMediaKind = 'audio' | 'video';

/** Reason a portal media file could not be loaded inside a board embed. */
export type BoardMediaErrorReason = 'forbidden' | 'not-found' | 'failed';

/** Outcome of loading an authenticated portal media file for an embeddable element. */
export type BoardMediaLoadResult =
  | { readonly ok: true; readonly blob: Blob }
  | { readonly ok: false; readonly reason: BoardMediaErrorReason };

/** Fetches an authenticated portal media file for the current viewer's role (teacher or student). */
export type BoardMediaLoader = (textbookId: string) => Promise<BoardMediaLoadResult>;

/** A validated embeddable target allowed by the portal CSP (ADR-0079). */
export type BoardEmbed =
  | {
      readonly kind: 'video-host';
      readonly embedUrl: string;
      readonly provider: Exclude<VideoProvider, 'OTHER'>;
    }
  | {
      readonly kind: 'portal-media';
      readonly textbookId: string;
      readonly mediaKind: PortalMediaKind | null;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CANONICAL_MEDIA_PATH =
  /^\/media\/textbooks\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
const API_MEDIA_PATH =
  /^\/api\/(?:teacher|me)\/textbooks\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/file$/i;
const PLACEHOLDER_ORIGIN = 'https://portal.invalid';

/**
 * Builds the canonical role-neutral, origin-independent link stored in an Excalidraw `embeddable`
 * element for a portal audio or video material (ADR-0079): `/media/textbooks/<uuid>?kind=audio|video`.
 */
export function portalMediaEmbedUrl(textbookId: string, kind?: PortalMediaKind): string {
  if (!UUID.test(textbookId)) {
    throw new Error(`Invalid textbook id: ${textbookId}`);
  }
  const normalized = textbookId.toLowerCase();
  return kind === undefined
    ? `/media/textbooks/${normalized}`
    : `/media/textbooks/${normalized}?kind=${kind}`;
}

/** Resolves the authenticated API endpoint for a portal media file according to the viewer's area. */
export function portalMediaFileUrl(textbookId: string, area: 'teacher' | 'cabinet'): string {
  const id = encodeURIComponent(textbookId);
  return area === 'teacher' ? `/api/teacher/textbooks/${id}/file` : `/api/me/textbooks/${id}/file`;
}

/** Whether `link` is a clickable `http://` or `https://` URL (blocks `javascript:`, `data:`, etc.). */
export function isSafeHttpUrl(link: string | null | undefined): boolean {
  if (typeof link !== 'string') return false;
  const trimmed = link.trim();
  if (trimmed === '') return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses an Excalidraw `embeddable` element link into either an allowed external video player
 * (YouTube no-cookie, Rutube, VK Video — matching existing CSP `frame-src`) or a portal media item.
 * Returns `null` for any disallowed origin, non-video URL or unsafe protocol.
 */
export function parseBoardEmbed(
  link: string | null | undefined,
  origin?: string,
): BoardEmbed | null {
  if (typeof link !== 'string') return null;
  const trimmed = link.trim();
  if (trimmed === '') return null;

  const portalMedia = parsePortalMedia(trimmed, origin);
  if (portalMedia !== null) return portalMedia;

  const video = parseVideoLink(trimmed);
  if (video === null || video.provider === 'OTHER') return null;
  const normalized = embedUrl(video);
  return normalized === null
    ? null
    : { kind: 'video-host', embedUrl: normalized, provider: video.provider };
}

/** Predicate for Excalidraw's `validateEmbeddable` prop (ADR-0079). */
export function isAllowedEmbed(link: string | null | undefined, origin?: string): boolean {
  return parseBoardEmbed(link, origin) !== null;
}

/** Determines whether a fetched portal media blob should render as `<audio>` or `<video>`. */
export function resolvePortalMediaKind(
  hint: PortalMediaKind | null,
  mimeType: string,
): PortalMediaKind {
  if (hint !== null) return hint;
  return mimeType.trim().toLowerCase().startsWith('audio/') ? 'audio' : 'video';
}

/** Localized fallback message for a portal media embed load error. */
export function mediaErrorMessage(reason: BoardMediaErrorReason): string {
  switch (reason) {
    case 'forbidden':
      return T.editor.embedForbidden;
    case 'not-found':
      return T.editor.embedNotFound;
    case 'failed':
      return T.editor.embedFailed;
  }
}

function parsePortalMedia(trimmed: string, origin?: string): BoardEmbed | null {
  let url: URL;
  if (trimmed.startsWith('/')) {
    // Reject protocol-relative URLs like `//evil.example/media/textbooks/...`.
    if (trimmed.startsWith('//')) return null;
    try {
      url = new URL(trimmed, PLACEHOLDER_ORIGIN);
    } catch {
      return null;
    }
  } else {
    if (!origin) return null;
    let parsedOrigin: string;
    try {
      const originUrl = new URL(origin);
      if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return null;
      parsedOrigin = originUrl.origin;
      url = new URL(trimmed);
    } catch {
      return null;
    }
    if (url.origin !== parsedOrigin) return null;
  }

  const canonical = CANONICAL_MEDIA_PATH.exec(url.pathname);
  if (canonical !== null) {
    const id = canonical[1];
    if (id === undefined) return null;
    const rawKind = url.searchParams.get('kind');
    if (rawKind !== null && rawKind !== 'audio' && rawKind !== 'video') return null;
    return {
      kind: 'portal-media',
      textbookId: id.toLowerCase(),
      mediaKind: rawKind,
    };
  }

  const api = API_MEDIA_PATH.exec(url.pathname);
  if (api !== null) {
    const id = api[1];
    if (id === undefined) return null;
    return {
      kind: 'portal-media',
      textbookId: id.toLowerCase(),
      mediaKind: null,
    };
  }

  return null;
}
