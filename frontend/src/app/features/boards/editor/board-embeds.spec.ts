import {
  isAllowedEmbed,
  isSafeHttpUrl,
  mediaErrorMessage,
  parseBoardEmbed,
  portalMediaEmbedUrl,
  portalMediaFileUrl,
  resolvePortalMediaKind,
} from './board-embeds';

const ID = '12345678-1234-4abc-8def-1234567890ab';
const ORIGIN = 'https://portal.example';

describe('board embeds and links', () => {
  it('builds role-neutral canonical portal media links and validates the id', () => {
    expect(portalMediaEmbedUrl(ID.toUpperCase(), 'audio')).toBe(
      `/media/textbooks/${ID}?kind=audio`,
    );
    expect(portalMediaEmbedUrl(ID, 'video')).toBe(`/media/textbooks/${ID}?kind=video`);
    expect(portalMediaEmbedUrl(ID)).toBe(`/media/textbooks/${ID}`);
    expect(() => portalMediaEmbedUrl('not-a-uuid')).toThrow();
  });

  it('resolves the authenticated file endpoint by viewer area', () => {
    expect(portalMediaFileUrl(ID, 'teacher')).toBe(`/api/teacher/textbooks/${ID}/file`);
    expect(portalMediaFileUrl(ID, 'cabinet')).toBe(`/api/me/textbooks/${ID}/file`);
  });

  it('allows only http and https clickable links', () => {
    expect(isSafeHttpUrl('https://example.com/lesson?a=1')).toBe(true);
    expect(isSafeHttpUrl('  http://example.com  ')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('blob:https://portal.example/123')).toBe(false);
    expect(isSafeHttpUrl(`/media/textbooks/${ID}?kind=audio`)).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);
    expect(isSafeHttpUrl(null)).toBe(false);
    expect(isSafeHttpUrl(undefined)).toBe(false);
  });

  it('normalizes allowed external video hosts to CSP-compliant embed URLs', () => {
    expect(parseBoardEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')).toEqual({
      kind: 'video-host',
      provider: 'YOUTUBE',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90',
    });
    expect(parseBoardEmbed('https://youtu.be/dQw4w9WgXcQ')).toEqual({
      kind: 'video-host',
      provider: 'YOUTUBE',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    });
    expect(parseBoardEmbed('https://rutube.ru/video/0123456789abcdef0123456789abcdef/')).toEqual({
      kind: 'video-host',
      provider: 'RUTUBE',
      embedUrl: 'https://rutube.ru/play/embed/0123456789abcdef0123456789abcdef',
    });
    expect(parseBoardEmbed('https://vk.com/video-12345_67890')).toEqual({
      kind: 'video-host',
      provider: 'VK',
      embedUrl: 'https://vkvideo.ru/video_ext.php?oid=-12345&id=67890',
    });
    expect(parseBoardEmbed('https://vkvideo.ru/video_ext.php?oid=-12345&id=67890')).toEqual({
      kind: 'video-host',
      provider: 'VK',
      embedUrl: 'https://vkvideo.ru/video_ext.php?oid=-12345&id=67890',
    });
  });

  it('parses canonical and same-origin portal media embed URLs', () => {
    expect(parseBoardEmbed(`/media/textbooks/${ID}?kind=audio`)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: 'audio',
    });
    expect(parseBoardEmbed(`/media/textbooks/${ID}?kind=video`)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: 'video',
    });
    expect(parseBoardEmbed(`/media/textbooks/${ID}`)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: null,
    });
    expect(parseBoardEmbed(`/api/teacher/textbooks/${ID}/file`)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: null,
    });
    expect(parseBoardEmbed(`/api/me/textbooks/${ID}/file`)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: null,
    });
    expect(parseBoardEmbed(`${ORIGIN}/media/textbooks/${ID}?kind=video`, ORIGIN)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: 'video',
    });
    expect(parseBoardEmbed(`${ORIGIN}/api/teacher/textbooks/${ID}/file`, ORIGIN)).toEqual({
      kind: 'portal-media',
      textbookId: ID,
      mediaKind: null,
    });
  });

  it('rejects disallowed external origins, cross-origin portal paths and unsafe schemes', () => {
    expect(isAllowedEmbed('https://vimeo.com/123456', ORIGIN)).toBe(false);
    expect(isAllowedEmbed('https://example.com/page', ORIGIN)).toBe(false);
    expect(isAllowedEmbed(`https://evil.example/media/textbooks/${ID}?kind=audio`, ORIGIN)).toBe(
      false,
    );
    expect(isAllowedEmbed(`//evil.example/media/textbooks/${ID}?kind=audio`, ORIGIN)).toBe(false);
    expect(isAllowedEmbed(`/media/textbooks/${ID}?kind=pdf`, ORIGIN)).toBe(false);
    expect(isAllowedEmbed('/media/textbooks/not-a-uuid', ORIGIN)).toBe(false);
    expect(isAllowedEmbed(`${ORIGIN}/media/textbooks/${ID}`)).toBe(false);
    expect(isAllowedEmbed(`${ORIGIN}/media/textbooks/${ID}`, 'javascript:alert(1)')).toBe(false);
    expect(isAllowedEmbed('javascript:alert(1)', ORIGIN)).toBe(false);
    expect(isAllowedEmbed('data:text/html,hi', ORIGIN)).toBe(false);
    expect(isAllowedEmbed('', ORIGIN)).toBe(false);
    expect(isAllowedEmbed(null, ORIGIN)).toBe(false);
  });

  it('resolves audio vs video from the hint or the fetched blob MIME type', () => {
    expect(resolvePortalMediaKind('audio', 'video/webm')).toBe('audio');
    expect(resolvePortalMediaKind('video', 'audio/mpeg')).toBe('video');
    expect(resolvePortalMediaKind(null, 'audio/mpeg')).toBe('audio');
    expect(resolvePortalMediaKind(null, 'AUDIO/ogg; codecs=opus')).toBe('audio');
    expect(resolvePortalMediaKind(null, 'video/mp4')).toBe('video');
    expect(resolvePortalMediaKind(null, '')).toBe('video');
  });

  it('maps media load error reasons to localized fallback messages', () => {
    expect(mediaErrorMessage('not-found')).toContain('недоступен');
    expect(mediaErrorMessage('forbidden')).toContain('не открыт');
    expect(mediaErrorMessage('failed')).toContain('Не удалось загрузить');
  });
});
