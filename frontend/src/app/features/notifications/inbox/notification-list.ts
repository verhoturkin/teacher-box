import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { dayTime } from '@shared/dates/day-label';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { injectMobile } from '@core/layout/mobile';
import { Busy } from '@shared/ui/busy';
import { ListRow } from '@shared/ui/list-row';
import { Swipe } from '@shared/ui/swipe';
import { NotificationItem } from '../data-access/notifications.models';
import { T } from '../i18n/texts';

/**
 * Notifications as a list: emphasized unread titles; a row with a link opens it on a tap (the title is its keyboard button), text and time and
 * «Отметить прочитанным» (on a phone a swipe sideways instead of the tick).
 */
@Component({
  selector: 'tb-notification-list',
  imports: [Button, ListRow, Swipe, Tooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="tb-list tb-list--no-lead tb-notifications" [attr.aria-label]="label()">
      @for (item of items(); track item.id) {
        <li
          tbListRow
          class="tb-notification"
          [class.tb-notification--unread]="!item.read"
          [class.tb-notification--link]="item.link !== null"
          [tbSwipe]="mobile() && !item.read"
          (tbSwiped)="markRead.emit(item)"
        >
          <div class="tb-list__text">
            @if (item.link !== null) {
              <button
                type="button"
                class="tb-list__title tb-notification__title tb-notification__open"
                (click)="opened.emit(item)"
              >
                {{ item.title }}
              </button>
            } @else {
              <span class="tb-list__title tb-notification__title">{{ item.title }}</span>
            }
            @if (item.body !== null) {
              <span class="tb-list__supporting tb-notification__body">{{ item.body }}</span>
            }
            <span class="tb-list__supporting">{{ dayTime(item.createdAt) }}</span>
          </div>
          <div class="tb-list__trail">
            <!-- a phone: a swipe marks it read, no tick -->
            @if (!item.read && !mobile()) {
              <p-button
                icon="tb-i tb-i-check"
                [text]="true"
                [pTooltip]="t.markRead"
                [rounded]="true"
                severity="secondary"
                [ariaLabel]="t.markRead"
                [loading]="busy().is('read-' + item.id)"
                (onClick)="markRead.emit(item)"
              />
            }
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    .tb-notifications {
      margin-bottom: var(--tb-space-2);
    }

    .tb-notification {
      align-items: flex-start;
    }

    .tb-notification--unread .tb-notification__title {
      font-weight: 500;
    }

    .tb-notification__open {
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }

    /* the whole row opens the notification: the title button stretches over it (the tick stays above) */
    .tb-notification--link {
      position: relative;
      cursor: pointer;
    }

    .tb-notification__open::after {
      content: '';
      position: absolute;
      inset: 0;
    }

    .tb-notification--link .tb-list__trail {
      position: relative;
      z-index: 1;
    }

    .tb-notification__body {
      white-space: pre-line;
    }
  `,
})
export class NotificationList {
  protected readonly dayTime = dayTime;
  protected readonly t = T.list;
  readonly items = input.required<readonly NotificationItem[]>();
  readonly label = input.required<string>();
  /** The requests of the panel: «Отметить прочитанным» spins while its request runs. */
  readonly busy = input.required<Busy>();
  readonly opened = output<NotificationItem>();
  readonly markRead = output<NotificationItem>();

  /** A phone: a swipe sideways marks an unread notification read. */
  protected readonly mobile = injectMobile();
}
