/** Video platforms whose players are allowed by the portal CSP `frame-src` (ADR-0047). */
export type VideoProvider = 'YOUTUBE' | 'RUTUBE' | 'VK' | 'OTHER';

/** What a link plays (ADR-0047); mirrors `VideoLink.parse` of the backend. */
export interface ParsedVideo {
  readonly provider: VideoProvider;
  /** The video on its platform; `null` for a plain link. */
  readonly videoId: string | null;
  readonly startSeconds: number | null;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PATH = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/;
const RUTUBE_PATH = /^\/(?:video|play\/embed|shorts)\/([0-9a-f]{32})/i;
const VK_VIDEO = /video(-?\d+_\d+)/;
const VK_ID = /^(-?\d+)_(\d+)$/;
const TIME = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/;

/** The player of an http(s) link; `null` — not a web link. */
export function parseVideoLink(text: string): ParsedVideo | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  const other: ParsedVideo = { provider: 'OTHER', videoId: null, startSeconds: null };
  switch (host) {
    case 'youtube.com':
    case 'youtube-nocookie.com':
    case 'music.youtube.com':
    case 'youtu.be':
      return youtube(url, host === 'youtu.be') ?? other;
    case 'rutube.ru': {
      const id = RUTUBE_PATH.exec(url.pathname)?.[1];
      return id === undefined
        ? other
        : { provider: 'RUTUBE', videoId: id.toLowerCase(), startSeconds: null };
    }
    case 'vk.com':
    case 'vk.ru':
    case 'vkvideo.ru':
      return vk(url) ?? other;
    default:
      return other;
  }
}

function youtube(url: URL, short: boolean): ParsedVideo | null {
  let id: string | undefined;
  if (short) {
    id = url.pathname.slice(1);
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v') ?? undefined;
  } else {
    id = YOUTUBE_PATH.exec(url.pathname)?.[1];
  }
  if (id === undefined || !YOUTUBE_ID.test(id)) {
    return null;
  }
  return {
    provider: 'YOUTUBE',
    videoId: id,
    startSeconds: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')),
  };
}

function vk(url: URL): ParsedVideo | null {
  if (url.pathname.startsWith('/video_ext.php')) {
    const oid = url.searchParams.get('oid');
    const id = url.searchParams.get('id');
    return oid !== null && /^-?\d+$/.test(oid) && id !== null && /^\d+$/.test(id)
      ? { provider: 'VK', videoId: `${oid}_${id}`, startSeconds: null }
      : null;
  }
  const id = VK_VIDEO.exec(`${url.pathname}?${decodeURIComponent(url.search)}`)?.[1];
  return id === undefined ? null : { provider: 'VK', videoId: id, startSeconds: null };
}

/** `90`, `90s`, `1m30s`, `1h2m3s`; anything else — from the beginning. */
function seconds(time: string | null): number | null {
  const match = time === null || time === '' ? null : TIME.exec(time);
  if (match === null) {
    return null;
  }
  const total = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return total > 0 ? total : null;
}

/** The address of the player inside the portal; `null` — a plain link (CSP `frame-src` allows only these). */
export function embedUrl(video: {
  readonly provider: VideoProvider;
  readonly videoId: string | null;
  readonly startSeconds: number | null;
}): string | null {
  const id = video.videoId;
  if (id === null) {
    return null;
  }
  switch (video.provider) {
    case 'YOUTUBE':
      return YOUTUBE_ID.test(id)
        ? `https://www.youtube-nocookie.com/embed/${id}${video.startSeconds === null ? '' : `?start=${String(video.startSeconds)}`}`
        : null;
    case 'RUTUBE':
      return /^[0-9a-f]{32}$/.test(id) ? `https://rutube.ru/play/embed/${id}` : null;
    case 'VK': {
      const parts = VK_ID.exec(id);
      return parts === null
        ? null
        : `https://vkvideo.ru/video_ext.php?oid=${parts[1] ?? ''}&id=${parts[2] ?? ''}`;
    }
    case 'OTHER':
      return null;
  }
}
