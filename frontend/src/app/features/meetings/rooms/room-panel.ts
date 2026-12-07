import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { NgTemplateOutlet } from '@angular/common';
import { Button } from 'primeng/button';
import { Card } from 'primeng/card';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Tooltip } from 'primeng/tooltip';
import { quietContext } from '@core/http/api-error.interceptor';
import { describeError } from '@core/http/error-messages';
import { Snackbar } from '@core/snackbar/snackbar';
import { MeetingsApi } from '../data-access/meetings-api';
import { MeetingRoom, RoomOwnerRef } from '../data-access/meetings.models';
import { T } from '../i18n/texts';

/** An http(s) address; spaces around it are trimmed when it is saved. */
const ROOM_LINK_PATTERN = /^\s*https?:\/\/\S+\s*$/;

/**
 * The call of a student or a group — a card of the Профиль tab of their card: one row like the messenger
 * row of «Связь» (489.6) — the room of the portal by default (ADR-0030) or the host of an external call
 * link, sent to the students from the row; the link field shows after «Своя ссылка» or while a link is set
 * (copy, replace, remove it). Every action is saved at once.
 */
@Component({
  selector: 'tb-room-panel',
  imports: [NgTemplateOutlet, ReactiveFormsModule, Button, Card, InputText, Message, Tooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (owner() !== null) {
      @if (bare()) {
        <div class="tb-form"><ng-container [ngTemplateOutlet]="body" /></div>
      } @else {
        <p-card [header]="t.title" styleClass="tb-section-card tb-section-card--flow">
          <div class="tb-form"><ng-container [ngTemplateOutlet]="body" /></div>
        </p-card>
      }
    }
    <ng-template #body>
      @if (owner(); as owner) {
        <ul class="tb-list tb-list--no-phone-lead" [attr.aria-label]="t.title">
          <li>
            <span class="tb-list__lead" aria-hidden="true"
              ><i class="tb-i tb-i-video_call"></i
            ></span>
            <div class="tb-list__text">
              @if (room(); as room) {
                <a class="tb-list__title" [href]="room.joinUrl" target="_blank" rel="noopener">{{
                  host(room.joinUrl)
                }}</a>
                <span class="tb-list__supporting">{{ t.custom }}</span>
              } @else {
                <span class="tb-list__title">{{ callsOn() ? t.portal : t.none }}</span>
              }
            </div>
            <div class="tb-list__trail">
              @if (room() !== null || callsOn()) {
                <p-button
                  [label]="owner.type === 'GROUP' ? t.sendGroup : t.sendStudent"
                  severity="secondary"
                  [loading]="pending()"
                  (onClick)="share(room()?.ownerId ?? owner.id)"
                />
              }
              @if (room() === null && !editing()) {
                <p-button
                  [label]="t.custom"
                  icon="tb-i tb-i-link"
                  [text]="true"
                  (onClick)="openLink()"
                />
              }
            </div>
          </li>
        </ul>
        @if (room() !== null || editing()) {
          <div class="tb-field">
            <label for="room-link">{{ t.link }}</label>
            <div class="tb-copy-row">
              <input
                #linkInput
                pInputText
                id="room-link"
                class="tb-grow"
                [formControl]="link"
                placeholder="https://telemost.yandex.ru/j/..."
                autocomplete="off"
                (keydown.enter)="$event.preventDefault(); save()"
              />
              @if (room(); as room) {
                <p-button
                  icon="tb-i tb-i-content_copy"
                  [text]="true"
                  [rounded]="true"
                  severity="secondary"
                  [pTooltip]="t.copy"
                  [ariaLabel]="t.copy"
                  (onClick)="copy(room.joinUrl)"
                />
                <p-button
                  icon="tb-i tb-i-delete"
                  [text]="true"
                  [rounded]="true"
                  severity="danger"
                  [pTooltip]="t.remove"
                  [ariaLabel]="t.remove"
                  [loading]="pending()"
                  (onClick)="remove(room)"
                />
              }
              <p-button
                [label]="room() === null ? t.add : t.replace"
                severity="secondary"
                [text]="true"
                [disabled]="
                  link.invalid || link.value.trim() === '' || link.value.trim() === room()?.joinUrl
                "
                [loading]="pending()"
                (onClick)="save()"
              />
            </div>
            @if (link.invalid) {
              <small class="tb-error">{{ t.invalid }}</small>
            }
          </div>
        }
        @if (error(); as message) {
          <p-message severity="error" styleClass="tb-form-message">{{ message }}</p-message>
        }
      }
    </ng-template>
  `,
})
export class RoomPanel {
  protected readonly t = T.room;
  private readonly api = inject(MeetingsApi);
  private readonly clipboard = inject(Clipboard);
  private readonly snackbar = inject(Snackbar);
  private readonly injector = inject(Injector);
  private readonly linkInput = viewChild<ElementRef<HTMLInputElement>>('linkInput');

  /** The student or the group whose room it is. */
  readonly owner = input<RoomOwnerRef | null>(null);
  /** Inside another card («Связь» of a student, 488.11): the fields without a card of their own. */
  readonly bare = input(false);

  protected readonly room = signal<MeetingRoom | null>(null);
  /** Built-in calls are set up: without a link the room of the portal is used (ADR-0030). */
  protected readonly callsOn = signal(false);
  protected readonly pending = signal(false);
  /** «Своя ссылка» was pressed: the field shows before a link is set. */
  protected readonly editing = signal(false);
  protected readonly error = signal<string | null>(null);
  readonly link = new FormControl('', {
    nonNullable: true,
    validators: [Validators.pattern(ROOM_LINK_PATTERN)],
  });

  constructor() {
    effect(() => {
      const owner = this.owner();
      this.room.set(null);
      this.editing.set(false);
      this.error.set(null);
      this.link.reset('');
      if (owner !== null) {
        this.load(owner.id);
      }
    });
  }

  save(): void {
    const owner = this.owner();
    const value = this.link.value.trim();
    if (owner !== null && value !== '' && this.link.valid) {
      this.run(this.api.enterLink(owner, value), (room) => {
        this.room.set(room);
        this.link.reset(room.joinUrl);
      });
    }
  }

  remove(room: MeetingRoom): void {
    this.run(this.api.removeRoom(room.ownerId), () => {
      this.room.set(null);
      this.editing.set(false);
      this.link.reset('');
    });
  }

  openLink(): void {
    this.editing.set(true);
    // the pressed button goes away: the focus moves to the field it opened
    afterNextRender(() => this.linkInput()?.nativeElement.focus(), { injector: this.injector });
  }

  /** The host of an external link names it in the row («telemost.yandex.ru»). */
  protected host(url: string): string {
    try {
      return new URL(url.trim()).host || url;
    } catch {
      return url;
    }
  }

  share(ownerId: string): void {
    this.run(this.api.share(ownerId), (recipients) => {
      this.snackbar.success(T.room.sent(recipients));
    });
  }

  copy(text: string): void {
    if (this.clipboard.copy(text)) {
      this.snackbar.success(T.room.copied);
    }
  }

  private load(ownerId: string): void {
    forkJoin({
      rooms: this.api.rooms(quietContext()),
      // the status only changes the words: without it the panel works as with calls off
      calls: this.api.calls(quietContext()).pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ rooms, calls }) => {
        if (this.owner()?.id !== ownerId) {
          return;
        }
        const room = rooms.find((candidate) => candidate.ownerId === ownerId) ?? null;
        this.room.set(room);
        this.link.reset(room?.joinUrl ?? '');
        this.callsOn.set(calls !== null && calls.status !== 'OFF');
      },
      error: () => {
        this.error.set(T.room.loadFailed);
      },
    });
  }

  private run<T>(request: Observable<T>, done: (value: T) => void): void {
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    request.subscribe({
      next: (value) => {
        this.pending.set(false);
        done(value);
      },
      error: (error: unknown) => {
        this.pending.set(false);
        this.error.set(describeError(error, T.room.failed));
      },
    });
  }
}
