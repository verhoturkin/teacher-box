import type { FilePolicy } from '@shared/files/check-files';
import { formatFileSize } from '@shared/files/file-size';
import { MyTextbook, Textbook, TextbookFormat, TextbookKind } from './data-access/textbooks.models';
import { T } from './i18n/texts';

export const TEXTBOOK_KIND_LABELS: Readonly<Record<TextbookKind, string>> = T.kinds;

export const TEXTBOOK_KIND_ICONS: Readonly<Record<TextbookKind, string>> = {
  TEXTBOOK: 'tb-i tb-i-menu_book',
  WORKBOOK: 'tb-i tb-i-stylus_note',
  AUDIO: 'tb-i tb-i-headphones',
  VIDEO: 'tb-i tb-i-smart_display',
  OTHER: 'tb-i tb-i-draft',
};

export const TEXTBOOK_FORMAT_LABELS: Readonly<Record<TextbookFormat, string>> = T.formats;

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'ogg',
  'oga',
  'opus',
  'm4a',
  'aac',
  'flac',
  'wma',
  'mka',
]);

const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'm4v',
  'webm',
  'mov',
  'ogv',
  'avi',
  'mpeg',
  'mpg',
  'wmv',
  'flv',
  'mkv',
  '3gp',
]);

/** Files a textbook takes (the backend checks them by content). */
export const TEXTBOOK_FILES =
  '.pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.wma,.mka,.mp4,.m4v,.webm,.mov,.ogv,.avi,.mpeg,.mpg,.wmv,.flv,.mkv,.3gp,audio/*,video/*';

/** What a textbook file may be before it is sent: the type, as the backend checks it. */
export const TEXTBOOK_POLICY: FilePolicy = {
  extensions: [
    'pdf',
    'doc',
    'docx',
    'png',
    'jpg',
    'jpeg',
    'webp',
    'gif',
    ...AUDIO_EXTENSIONS,
    ...VIDEO_EXTENSIONS,
  ],
};

/** A Word file: the teacher gives its number of pages. */
export function isDocumentFile(name: string): boolean {
  return /\.docx?$/i.test(name);
}

/** Detects whether a picked file is audio or video from its MIME type or extension. */
export function detectMediaKind(file: Pick<File, 'name' | 'type'>): 'AUDIO' | 'VIDEO' | null {
  const mime = file.type.toLowerCase();
  if (mime.startsWith('audio/')) return 'AUDIO';
  if (mime.startsWith('video/')) return 'VIDEO';
  const dot = file.name.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = file.name.slice(dot + 1).toLowerCase();
  if (AUDIO_EXTENSIONS.has(ext)) return 'AUDIO';
  if (VIDEO_EXTENSIONS.has(ext)) return 'VIDEO';
  return null;
}

/** «120 с.»; nothing when unknown. */
export function pagesText(pageCount: number | null): string | null {
  return pageCount === null ? null : T.pages(pageCount);
}

/** «PDF, 120 с., 4,2 МБ». */
export function fileText(textbook: Pick<Textbook, 'format' | 'pageCount' | 'size'>): string {
  return [
    TEXTBOOK_FORMAT_LABELS[textbook.format],
    pagesText(
      textbook.format === 'PDF' || textbook.format === 'DOCUMENT' ? textbook.pageCount : null,
    ),
    formatFileSize(textbook.size),
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** The students and groups of a textbook in one line; those who are gone are skipped. */
export function textbookMembersText(textbook: Textbook): string {
  const names = textbook.members.flatMap((member) =>
    member.name === null ? [] : [member.type === 'GROUP' ? T.group(member.name) : member.name],
  );
  return names.length === 0 ? T.notOpened : names.join(', ');
}

/** «Учебник · Английский · PDF, 120 с., 4,2 МБ». */
export function textbookDetails(textbook: Textbook | MyTextbook): string {
  return [TEXTBOOK_KIND_LABELS[textbook.kind], textbook.courseName, fileText(textbook)]
    .filter((part) => part !== null)
    .join(' · ');
}
