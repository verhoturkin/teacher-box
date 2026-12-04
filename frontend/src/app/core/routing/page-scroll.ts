import { DOCUMENT, ViewportScroller } from '@angular/common';
import { inject } from '@angular/core';
import { NavigationEnd, Router, Scroll, UrlSerializer } from '@angular/router';
import { detailParams } from './page-transitions';

/**
 * Where the window stands after a navigation (on compact and medium the page scrolls the window): a new
 * page — another path or another detail of the query (`data-tb-detail-params`) — opens at the top, «Back»
 * returns to the place it left, a tab or a filter in the query keeps the place. The router's own
 * `scrollPositionRestoration: 'enabled'` would also jump to the top on every query change (a filter
 * typed into a search field). Call in an injection context once, after `withInMemoryScrolling`.
 */
export function scrollPages(): void {
  const router = inject(Router);
  const scroller = inject(ViewportScroller);
  const serializer = inject(UrlSerializer);
  const document = inject(DOCUMENT);
  // the first page keeps what the browser gives it (a reload restores its place)
  let shown: string | null = null;
  router.events.subscribe((event) => {
    if (!(event instanceof Scroll)) {
      return;
    }
    const source = event.routerEvent;
    const url = source instanceof NavigationEnd ? source.urlAfterRedirects : source.url;
    const previous = shown;
    shown = url;
    if (event.position) {
      scroller.scrollToPosition(event.position, { behavior: 'instant' });
    } else if (event.anchor === null && previous !== null && newPage(previous, url)) {
      scroller.scrollToPosition([0, 0], { behavior: 'instant' });
    }
  });

  function newPage(from: string, to: string): boolean {
    const path = (url: string): string => url.split(/[?#]/)[0] ?? url;
    if (path(from) !== path(to)) {
      return true;
    }
    const before = serializer.parse(from).queryParams;
    const after = serializer.parse(to).queryParams;
    return detailParams(document).some((name) => (before[name] ?? null) !== (after[name] ?? null));
  }
}
