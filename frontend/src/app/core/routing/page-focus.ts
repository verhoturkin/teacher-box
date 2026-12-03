import { DOCUMENT } from '@angular/common';
import { Injector, afterNextRender, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

/**
 * A page whose focus was lost (the clicked «Войти» left with its page) puts it at its start, the
 * `<main>`, without scrolling (WCAG 2.4.3). Otherwise the browser focuses the first `autofocus` element
 * itself and scrolls to it: PrimeNG 21 marks every `p-button` `autofocus="true"` (484.4). A focus a page
 * or the user keeps (a field, a rail link) stays. Call in an injection context once.
 */
export function focusPages(): void {
  const router = inject(Router);
  const document = inject(DOCUMENT);
  const injector = inject(Injector);
  router.events.subscribe((event) => {
    if (!(event instanceof NavigationEnd)) {
      return;
    }
    // after the render that shows the page: before the browser's own autofocus on the next frame
    afterNextRender(
      () => {
        const active = document.activeElement;
        const main = document.querySelector('main');
        if (main !== null && (active === null || active === document.body)) {
          main.tabIndex = -1;
          main.focus({ preventScroll: true });
        }
      },
      { injector },
    );
  });
}
