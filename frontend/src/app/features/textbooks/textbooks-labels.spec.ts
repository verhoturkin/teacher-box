import { aMyTextbook, aTextbook, aWorkbook } from '@testing/textbooks-fixtures';
import { isMediaFormat } from './data-access/textbooks.models';
import {
  detectMediaKind,
  fileText,
  isDocumentFile,
  pagesText,
  textbookDetails,
  textbookMembersText,
} from './textbooks-labels';

describe('textbooks labels', () => {
  it('describes a textbook in one line', () => {
    expect(textbookDetails(aTextbook())).toBe('Учебник · Английский · PDF, 120 с., 4,2 МБ');
    expect(textbookDetails(aWorkbook({ pageCount: null }))).toBe('Рабочая тетрадь · Word, 20 КБ');
    expect(textbookDetails(aMyTextbook({ kind: 'OTHER', courseName: null }))).toBe(
      'Другое · PDF, 120 с., 4,2 МБ',
    );
    expect(fileText({ format: 'IMAGE', pageCount: 1, size: 100 })).toBe('картинка, 100 Б');
    expect(pagesText(null)).toBeNull();
    expect(fileText({ format: 'AUDIO', pageCount: null, size: 2048 })).toContain('аудио,');
    expect(fileText({ format: 'VIDEO', pageCount: null, size: 4096 })).toContain('видео,');
    expect(isMediaFormat('AUDIO')).toBe(true);
    expect(isMediaFormat('VIDEO')).toBe(true);
    expect(isMediaFormat('PDF')).toBe(false);
  });

  it('detects audio and video files by MIME type or extension', () => {
    expect(detectMediaKind({ name: 'track.mp3', type: 'audio/mpeg' })).toBe('AUDIO');
    expect(detectMediaKind({ name: 'clip.webm', type: 'audio/webm' })).toBe('AUDIO');
    expect(detectMediaKind({ name: 'lesson.mp4', type: 'video/mp4' })).toBe('VIDEO');
    expect(detectMediaKind({ name: 'voice.ogg', type: '' })).toBe('AUDIO');
    expect(detectMediaKind({ name: 'movie.MKV', type: '' })).toBe('VIDEO');
    expect(detectMediaKind({ name: 'book.pdf', type: 'application/pdf' })).toBeNull();
    expect(detectMediaKind({ name: 'README', type: '' })).toBeNull();
  });

  it('names the members, skipping those who are gone', () => {
    expect(textbookMembersText(aTextbook())).toBe('Мария, группа «ОГЭ»');
    expect(
      textbookMembersText(aTextbook({ members: [{ type: 'STUDENT', id: 'x', name: null }] })),
    ).toBe('ученикам не открыт');
  });

  it('tells a Word file by its name', () => {
    expect(isDocumentFile('a.DOCX')).toBe(true);
    expect(isDocumentFile('a.doc')).toBe(true);
    expect(isDocumentFile('a.pdf')).toBe(false);
  });
});
