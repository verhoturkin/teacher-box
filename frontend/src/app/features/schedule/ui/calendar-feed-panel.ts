import { API_SCOPE } from '@core/http/api-scope';
import { dayLabel } from '@shared/dates/day-label';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Button } from 'primeng/button';
import { CopyField } from '@shared/ui/copy-field';
import { Card } from 'primeng/card';
import { Portal } from '@core/portal/portal';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { ScheduleApi } from '../data-access/schedule-api';
import { CalendarFeed } from '../data-access/schedule.models';
import { Busy } from '@shared/ui/busy';
import { T } from '../i18n/texts';

/**
 * Subscription to the schedule from Google, Apple or Yandex Calendar by a secret link. The link is
 * shown once, right after it is created; a new link replaces the old one. `embedded` — an option of
 * the teacher's «Занятия в вашем календаре» card: no card and no lead of its own.
 */
@Component({
  selector: 'tb-calendar-feed-panel',
  imports: [Button, Card, CopyField, LoadStateView, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (embedded()) {
      <ng-container [ngTemplateOutlet]="content" />
    } @else {
      <p-card [header]="t.title" styleClass="tb-section-card">
        <ng-container [ngTemplateOutlet]="content" />
      </p-card>
    }
    <ng-template #content>
      <tb-load-state [state]="state" [what]="t.what" [compact]="true" (retry)="load()">
        @if (feed(); as feed) {
          @if (url(); as link) {
            <p>{{ t.copyHint }}</p>
            <div class="tb-field">
              <label for="calendar-feed-link">{{ t.link }}</label>
              <tb-copy-field
                inputId="calendar-feed-link"
                [value]="link"
                [copyLabel]="t.copy"
                [copiedText]="t.copied"
              />
            </div>
            <ul class="tb-muted tb-feed-help">
              <li>{{ t.google }}</li>
              <li>
                {{ t.appleBefore }} <a [href]="webcal()">{{ t.apple }}</a
                >.
              </li>
              <li>{{ t.yandex }}</li>
            </ul>
            <small class="tb-muted">{{ t.refresh }}</small>
          } @else if (feed.enabled) {
            <p class="tb-muted">{{ t.created(dayLabel(feed.createdAt)) }}</p>
          } @else if (!embedded()) {
            <p class="tb-muted">{{ family ? t.familyAbout : t.about }}</p>
          }
          <div class="tb-actions">
            <p-button
              [label]="feed.enabled ? t.renew : t.get"
              icon="tb-i tb-i-link"
              severity="secondary"
              [loading]="pending()"
              (onClick)="create()"
            />
            @if (feed.enabled) {
              <p-button
                [label]="t.disable"
                severity="danger"
                [text]="true"
                [loading]="busy.is('disable')"
                (onClick)="disable()"
              />
            }
          </div>
        }
      </tb-load-state>
    </ng-template>
  `,
  styles: `
    .tb-feed-help {
      margin: var(--tb-space-3) 0 var(--tb-space-2);
      padding-left: var(--tb-hint-indent);
    }

    .tb-actions {
      margin-top: var(--tb-space-3);
    }
  `,
})
export class CalendarFeedPanel implements OnInit {
  protected readonly dayLabel = dayLabel;
  protected readonly t = T.feed;
  readonly embedded = input(false);
  /** The parent's link: the lessons of all the children (ADR-0069). */
  protected readonly family = inject(API_SCOPE).readOnly;
  protected readonly busy = new Busy();
  private readonly api = inject(ScheduleApi);
  private readonly portal = inject(Portal);

  protected readonly feed = signal<CalendarFeed | null>(null);
  protected readonly pending = signal(false);
  protected readonly url = computed(() => {
    const path = this.feed()?.path ?? null;
    return path === null ? null : this.portal.link(path);
  });
  protected readonly webcal = computed(() => this.url()?.replace(/^https?:/, 'webcal:') ?? '');
  protected readonly state = new LoadState();

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.api
      .feed()
      .pipe(this.state.track())
      .subscribe((feed) => {
        this.feed.set(feed);
      });
  }

  create(): void {
    this.pending.set(true);
    this.api.createFeed().subscribe({
      next: (feed) => {
        this.pending.set(false);
        this.feed.set(feed);
      },
      error: () => {
        this.pending.set(false);
      },
    });
  }

  disable(): void {
    this.busy.guard('disable', this.api.disableFeed()).subscribe(() => {
      this.feed.set({ enabled: false, createdAt: null, path: null });
    });
  }
}
