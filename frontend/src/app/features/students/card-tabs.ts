import { inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Tabs } from 'primeng/tabs';
import { UnsavedChanges } from '@core/routing/unsaved-changes';
import { SHARED_T } from '@shared/i18n/texts';
import { Confirm } from '@shared/ui/confirm';

/**
 * The tabs of a student's card (redesign spec §8), named in the address as `?tab=`; Занятия is the default and
 * is left out of the address (488.10: no Обзор, an old `?tab=overview` opens Занятия).
 */
export const CARD_TABS = ['lessons', 'homework', 'payments', 'tags', 'profile'] as const;

export type CardTab = (typeof CARD_TABS)[number];

/** The tabs of a group's card (redesign spec §8). */
export const GROUP_TABS = ['lessons', 'homework', 'members', 'profile'] as const;

export type GroupTab = (typeof GROUP_TABS)[number];

export const DEFAULT_TAB = 'lessons';

/** The tab of `?tab=`; an unknown or missing one is Занятия. */
export function cardTab(value: string | null | undefined): CardTab {
  return CARD_TABS.find((tab) => tab === value) ?? DEFAULT_TAB;
}

/** The tab of `?tab=` on a group's card; an unknown or missing one is Занятия. */
export function groupTab(value: string | null | undefined): GroupTab {
  return GROUP_TABS.find((tab) => tab === value) ?? DEFAULT_TAB;
}

/** A tab chosen: `?tab=` names it, Занятия (the first) leaves the address without it. */
export function showTab(router: Router, route: ActivatedRoute, tab: string): void {
  void router.navigate([], {
    relativeTo: route,
    queryParams: { tab: tab === DEFAULT_TAB ? null : tab },
    queryParamsHandling: 'merge',
    replaceUrl: true,
  });
}

/**
 * Called in an injection context: the check before the card's Профиль with unsaved changes is left (another tab,
 * another student, another page; 488.11) — «Отменить изменения?»; `true` — leave.
 */
export function injectLeaveCheck(): () => boolean | Promise<boolean> {
  const unsaved = inject(UnsavedChanges);
  const confirm = inject(Confirm);
  let pending: Promise<boolean> | null = null;
  // a second check while the dialog is open (a doubled tab event, the route guard) joins it
  return () => {
    if (!unsaved.dirty()) {
      return true;
    }
    pending ??= confirm
      .danger({
        header: SHARED_T.dialog.discardTitle,
        message: SHARED_T.dialog.discardText,
        acceptLabel: SHARED_T.dialog.discard,
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}

/**
 * Called in an injection context of a card: the choice of a tab — `?tab=` names it (`showTab`); Профиль with
 * unsaved changes asks first, and kept, the tabs show the current one again.
 */
export function injectChooseTab(
  current: () => string,
  tabs: () => Tabs,
): (tab: string) => Promise<void> {
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const mayLeave = injectLeaveCheck();
  return async (tab) => {
    if (tab === current()) {
      return;
    }
    if (await mayLeave()) {
      showTab(router, route, tab);
    } else {
      tabs().value.set(current());
    }
  };
}
