import { DOCUMENT, ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { type Event, NavigationEnd, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';
import { scrollPages } from './page-scroll';

describe('scrollPages', () => {
  let events = new Subject<Event>();
  const scrollToPosition = vi.fn();
  let id = 0;

  function arrive(url: string, position: [number, number] | null = null): void {
    events.next(new Scroll(new NavigationEnd(++id, url, url), position, null));
  }

  beforeEach(() => {
    scrollToPosition.mockClear();
    events = new Subject<Event>();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events } },
        { provide: ViewportScroller, useValue: { scrollToPosition } },
      ],
    });
    TestBed.runInInjectionContext(scrollPages);
  });

  afterEach(() => {
    TestBed.inject(DOCUMENT).body.replaceChildren();
  });

  it('opens a new page at the top: the detail of a scrolled list on a phone (484.3)', () => {
    arrive('/teacher/students');
    expect(scrollToPosition).not.toHaveBeenCalled();

    arrive('/teacher/students/s1');
    expect(scrollToPosition).toHaveBeenCalledExactlyOnceWith([0, 0], { behavior: 'instant' });
  });

  it('returns to the place on «Back» and keeps it when only a tab or a filter changes', () => {
    arrive('/teacher/homework');
    arrive('/teacher/homework?filter=done&q=дроби');
    expect(scrollToPosition).not.toHaveBeenCalled();

    arrive('/teacher/homework', [0, 640]);
    expect(scrollToPosition).toHaveBeenCalledExactlyOnceWith([0, 640], { behavior: 'instant' });
  });

  it('opens another detail chosen in the query at the top', () => {
    const document = TestBed.inject(DOCUMENT);
    document.body.innerHTML =
      '<div class="tb-shell__content"><div data-tb-detail-params="course tab"></div></div>';
    arrive('/teacher/materials?course=c1&view=grid');
    arrive('/teacher/materials?course=c1&view=list');
    expect(scrollToPosition).not.toHaveBeenCalled();

    arrive('/teacher/materials?course=c2&view=list');
    expect(scrollToPosition).toHaveBeenCalledExactlyOnceWith([0, 0], { behavior: 'instant' });
  });
});
