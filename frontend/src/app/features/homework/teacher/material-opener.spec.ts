import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { FileOpener } from '@shared/files/file-opener';
import { attachment, boundTextbook } from '@testing/homework-fixtures';
import { testProviders } from '@testing/setup';
import { MaterialOpener, firstPage } from './material-opener';

describe('MaterialOpener', () => {
  it('finds the first bound page', () => {
    expect(firstPage('12-14, 20')).toBe(12);
    expect(firstPage('20, 7-8')).toBe(7);
    expect(firstPage(null)).toBeNull();
  });

  it('opens a bound PDF in the viewer with ?page=N, and opens images, Word and files as before', async () => {
    TestBed.configureTestingModule({ providers: testProviders() });
    const backend = TestBed.inject(HttpTestingController);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const open = vi.spyOn(TestBed.inject(FileOpener), 'open').mockImplementation((content) => {
      content.subscribe();
    });
    const materials = TestBed.inject(MaterialOpener);

    materials.textbook(boundTextbook({ textbookId: 't-1', pages: '12-14' }));
    expect(navigate).toHaveBeenCalledWith(['/teacher/textbooks', 't-1'], {
      queryParams: { page: 12 },
    });

    materials.textbook(boundTextbook({ textbookId: 't-2', pages: null }));
    expect(navigate).toHaveBeenCalledWith(['/teacher/textbooks', 't-2'], { queryParams: {} });
    expect(open).not.toHaveBeenCalled();

    const winOpen = vi.spyOn(window, 'open').mockReturnValue(null);
    materials.textbook(boundTextbook({ textbookId: 't-3', pages: '5-7' }), { newTab: true });
    expect(winOpen).toHaveBeenCalledWith('/teacher/textbooks/t-3?page=5', '_blank', 'noopener');
    winOpen.mockRestore();

    materials.textbook(boundTextbook({ textbookId: 'img', format: 'IMAGE', pages: null }));
    backend
      .expectOne('/api/teacher/textbooks/img/file')
      .flush(new Blob(['PNG'], { type: 'image/png' }));
    const [, showable, filename] = open.mock.calls[0] ?? [];
    expect(showable).toBe(true);
    expect(filename?.(new Blob([], { type: 'image/png' }))).toBe('Spotlight 5.png');

    materials.textbook(boundTextbook({ textbookId: 'w', format: 'DOCUMENT', pages: null }));
    backend.expectOne('/api/teacher/textbooks/w/file').flush(new Blob(['PK']));
    expect(open.mock.calls[1]?.[1]).toBe(false);

    materials.file(attachment({ id: 'f-1', contentType: 'application/zip', filename: 'a.zip' }));
    backend.expectOne('/api/teacher/homework/attachments/f-1').flush(new Blob(['PK']));
    expect(open.mock.calls[2]?.[1]).toBe(false);
    expect(open.mock.calls[2]?.[2](new Blob())).toBe('a.zip');
    await Promise.resolve();
  });
});
