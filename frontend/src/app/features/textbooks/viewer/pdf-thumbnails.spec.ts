import { ComponentFixture, TestBed } from '@angular/core/testing';
import { fakePdf } from '@testing/pdf-fake';
import { testProviders } from '@testing/setup';
import type { PdfDocument, PdfEngine } from './pdf-loader';
import { PdfThumbnails } from './pdf-thumbnails';

describe('PdfThumbnails', () => {
  let fixture: ComponentFixture<PdfThumbnails>;
  let doc: PdfDocument;
  let engine: PdfEngine;

  beforeEach(async () => {
    const fake = fakePdf(5);
    engine = fake.engine;
    doc = await engine.loadDocument({ url: '/test.pdf' }).promise;

    TestBed.configureTestingModule({
      imports: [PdfThumbnails],
      providers: [...testProviders()],
    });
    fixture = TestBed.createComponent(PdfThumbnails);
    fixture.componentRef.setInput('document', doc);
    fixture.componentRef.setInput('engine', engine);
    fixture.componentRef.setInput('numPages', 5);
    fixture.componentRef.setInput('selectedPages', new Set<number>());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fixture.destroy();
  });

  function thumbItems(): HTMLElement[] {
    const host: unknown = fixture.nativeElement;
    if (!(host instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    return Array.from(host.querySelectorAll<HTMLElement>('.tb-pdf-thumb'));
  }

  it('scrolls the matching thumbnail into view when currentPage changes in rail mode', () => {
    fixture.componentRef.setInput('mode', 'rail');
    fixture.componentRef.setInput('currentPage', 1);
    fixture.detectChanges();

    const items = thumbItems();
    expect(items).toHaveLength(5);

    const spies = items.map((item) => {
      const spy = vi.fn();
      item.scrollIntoView = spy;
      return spy;
    });

    fixture.componentRef.setInput('currentPage', 4);
    fixture.detectChanges();

    expect(spies[3]).toHaveBeenCalledTimes(1);
    expect(spies[3]).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    expect(spies[0]).not.toHaveBeenCalled();
    expect(spies[1]).not.toHaveBeenCalled();
    expect(spies[2]).not.toHaveBeenCalled();
    expect(spies[4]).not.toHaveBeenCalled();
  });

  it('does not call scrollIntoView when currentPage changes in grid mode', () => {
    fixture.componentRef.setInput('mode', 'grid');
    fixture.componentRef.setInput('currentPage', 1);
    fixture.detectChanges();

    const spies = thumbItems().map((item) => {
      const spy = vi.fn();
      item.scrollIntoView = spy;
      return spy;
    });

    fixture.componentRef.setInput('currentPage', 3);
    fixture.detectChanges();

    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('does not throw or call scrollIntoView when currentPage is 0 or scrollIntoView is absent', () => {
    fixture.componentRef.setInput('mode', 'rail');
    fixture.componentRef.setInput('currentPage', 0);
    expect(() => {
      fixture.detectChanges();
    }).not.toThrow();

    const spies = thumbItems().map((item) => {
      const spy = vi.fn();
      item.scrollIntoView = spy;
      return spy;
    });

    fixture.componentRef.setInput('currentPage', 0);
    expect(() => {
      fixture.detectChanges();
    }).not.toThrow();
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }

    // Also verify missing scrollIntoView (e.g. raw jsdom element) does not throw on valid page.
    const item2 = thumbItems()[1];
    if (!item2) throw new Error('Expected thumbnail 2');
    Reflect.deleteProperty(item2, 'scrollIntoView');
    fixture.componentRef.setInput('currentPage', 2);
    expect(() => {
      fixture.detectChanges();
    }).not.toThrow();
  });
});
