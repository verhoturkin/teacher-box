export { embedUrl, parseVideoLink, type ParsedVideo } from '@shared/media/video-embed';

/** A new paragraph of a transcript starts this long after the previous one (as the backend's captions). */
const PARAGRAPH_SECONDS = 30;
const CUE_TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,]\d{1,3}\s*-->/;

/**
 * An .srt or .vtt file as a transcript: paragraphs of about 30 seconds, `[m:ss] text`; tags (`<i>`, `{\an8}`) and
 * cue numbers dropped. Any other text is taken as it is.
 */
export function subtitlesToTranscript(file: string): string {
  const blocks = file.replace(/\r/g, '').split(/\n{2,}/);
  const paragraphs: string[] = [];
  let current: string[] = [];
  let start = -1;
  let cues = 0;
  for (const block of blocks) {
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => CUE_TIME.test(line));
    if (timing < 0) {
      continue;
    }
    const match = CUE_TIME.exec(lines[timing] ?? '');
    const at =
      Number(match?.[1] ?? 0) * 3600 + Number(match?.[2] ?? 0) * 60 + Number(match?.[3] ?? 0);
    const text = lines
      .slice(timing + 1)
      .join(' ')
      .replace(/<[^>]*>|\{\\[^}]*\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    cues++;
    if (text === '') {
      continue;
    }
    if (current.length > 0 && at - start >= PARAGRAPH_SECONDS) {
      paragraphs.push(`[${clock(start)}] ${current.join(' ')}`);
      current = [];
    }
    if (current.length === 0) {
      start = at;
    }
    current.push(text);
  }
  if (current.length > 0) {
    paragraphs.push(`[${clock(start)}] ${current.join(' ')}`);
  }
  return cues === 0 ? file.trim() : paragraphs.join('\n');
}

/** `0:05`, `12:34`, `1:02:03`. */
export function clock(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes)}:${seconds}`;
}
