import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { type Event, NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { requireElement } from '@testing/dom';
import { focusPages } from './page-focus';

describe('focusPages', () => {
  let events = new Subject<Event>();
  let document: Document;

  function arrive(url: string): void {
    events.next(new NavigationEnd(1, url, url));
    TestBed.tick();
  }

  beforeEach(() => {
    events = new Subject<Event>();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events } }] });
    TestBed.runInInjectionContext(focusPages);
    document = TestBed.inject(DOCUMENT);
    document.body.innerHTML =
      '<main><h1>Состояние</h1><button autofocus>?</button></main><input aria-label="Поиск">';
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('puts a lost focus at the page start without scrolling, not on an autofocus button (484.4)', () => {
    const main = requireElement(document.body, 'main', HTMLElement);
    const focus = vi.spyOn(main, 'focus');

    arrive('/admin/status');

    expect(document.activeElement).toBe(main);
    expect(main.tabIndex).toBe(-1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('leaves a focus the page or the user keeps', () => {
    const search = requireElement(document.body, 'input', HTMLInputElement);
    search.focus();

    arrive('/teacher/students?q=Анна');

    expect(document.activeElement).toBe(search);
  });
});
