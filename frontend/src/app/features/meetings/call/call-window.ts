import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { Button } from 'primeng/button';
import { Message } from 'primeng/message';
import { LoadingIndicator } from '@shared/ui/loading-indicator';
import { injectMobile } from '@core/layout/mobile';
import { AuthService } from '@core/auth/auth.service';
import { Portal } from '@core/portal/portal';
import { Confirm } from '@shared/ui/confirm';
import { CallChat } from './call-chat';
import { CallParticipant } from './call-engine';
import { CallControls } from './call-controls';
import { gridSize, stageLayout } from './call-layout';
import { pipSupported, tryOpenPip } from './call-pip';
import { CallSelf } from './call-self';
import { CallSession } from './call-session';
import { CallTile } from './call-tile';
import { T } from '../i18n/texts';
import { SHARED_T } from '@shared/i18n/texts';

const IDLE_MS = 3000;

/**
 * The full call window over the portal: the stage (see `stageLayout`), the floating toolbar, the
 * states «Подключение…», «Переподключение…» and the end of the call. Esc closes an ended call. In a
 * floating window (Picture-in-Picture, Chromium) the title bar, the stage and the compact controls
 * stay: menus and dialogs open in the tab. Elsewhere the call stays in the tab.
 */
@Component({
  selector: 'tb-call-window',
  imports: [Button, Message, LoadingIndicator, CallChat, CallControls, CallSelf, CallTile],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Global class names, loaded with the call (design-system «Where it lives»)
  encapsulation: ViewEncapsulation.None,
  styleUrl: './call-window.scss',
  host: {
    class: 'tb-call-window',
    '[class.tb-call-window--chat]': 'chat()',
    '[class.tb-call-window--pip]': 'session.pip()',
    '[class.tb-call-window--sharing]': 'sharingInPip()',
    '[class.tb-call-window--idle]': 'idle()',
    '(pointermove)': 'wake()',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'tb-call-title',
    '(keydown.escape)': 'escape()',
  },
  template: `
    <header class="tb-call-window__header">
      <h2 id="tb-call-title" class="tb-call-window__title" tabindex="-1" #title>
        {{ session.target()?.title }}
      </h2>
      <span class="tb-call-window__meta">
        @switch (session.phase()) {
          @case ('connecting') {
            {{ t.connecting }}
          }
          @case ('reconnecting') {
            <span class="tb-call-window__warning">{{ t.reconnecting }}</span>
          }
          @case ('connected') {
            {{ elapsed() }} ·
            {{ t.participants(session.participants().length) }}
          }
        }
      </span>
    </header>

    @if (session.phase() === 'ended') {
      <div class="tb-call-window__end">
        <i class="tb-i tb-i-call_end tb-call-window__end-icon" aria-hidden="true"></i>
        <p role="alert">{{ session.endText() }}</p>
        <div class="tb-actions">
          <p-button
            [label]="c.close"
            severity="secondary"
            [text]="true"
            (onClick)="session.close()"
          />
          <p-button [label]="t.retry" icon="tb-i tb-i-videocam" (onClick)="session.retry()" />
        </div>
      </div>
    } @else if (session.phase() === 'connecting') {
      <div class="tb-call-window__end" role="status">
        <tb-loading-indicator [ariaLabel]="t.joining" />
        <p>{{ t.joining }}</p>
      </div>
    } @else {
      @if (session.audioBlocked() || pipPrompt()) {
        <div class="tb-call-window__notices">
          @if (session.audioBlocked()) {
            <p-message severity="info" styleClass="tb-call-window__notice">
              <span>{{ t.audioBlocked }}</span>
              <p-button
                [label]="t.startAudio"
                severity="secondary"
                [text]="true"
                (onClick)="session.startAudio()"
              />
            </p-message>
          }
          @if (pipPrompt()) {
            <p-message severity="info" styleClass="tb-call-window__notice">
              <span>{{ t.sharingScreen }}</span>
              <p-button
                [label]="t.minimizeToPip"
                icon="tb-i tb-i-picture_in_picture_alt"
                (onClick)="float()"
              />
            </p-message>
          }
        </div>
      }
      @if (sharingInPip()) {
        <div class="tb-call-window__sharing" role="status">
          <span class="tb-call-window__sharing-label">
            <i class="tb-i tb-i-present_to_all" aria-hidden="true"></i>
            <span>{{ t.sharingScreen }}</span>
          </span>
          <p-button
            [label]="t.stopSharing"
            icon="tb-i tb-i-stop"
            severity="danger"
            [text]="true"
            (onClick)="session.toggleScreen()"
          />
        </div>
      }
      <div class="tb-call-stage" [class]="'tb-call-stage tb-call-stage--' + layout().kind">
        @if (layout().main; as main) {
          <tb-call-tile
            class="tb-call-stage__main"
            [participant]="main.participant"
            [screen]="main.screen"
            [moderation]="moderation()"
            (muted)="session.mute(main.participant.id)"
            (removed)="remove(main.participant)"
          />
        }
        @if (layout().inset; as inset) {
          <tb-call-self [participant]="inset" />
        }
        @if (layout().tiles.length > 0) {
          <div
            class="tb-call-stage__tiles"
            [style.--tb-call-columns]="grid().columns"
            [style.--tb-call-rows]="grid().rows"
          >
            @for (person of layout().tiles; track person.id) {
              <tb-call-tile
                [participant]="person"
                [moderation]="moderation()"
                (muted)="session.mute(person.id)"
                (removed)="remove(person)"
              />
            }
          </div>
        }
        @if (layout().kind === 'alone') {
          <p class="tb-call-stage__waiting">{{ t.alone }}</p>
        }
      </div>
    }
    <tb-call-controls
      class="tb-call-window__controls"
      [compact]="session.pip()"
      (pictureInPicture)="float()"
    />
    @if (chat()) {
      <tb-call-chat />
    }
    <div class="tb-sr-only" aria-live="polite">{{ session.announcement() }}</div>
  `,
})
export class CallWindow implements AfterViewInit {
  protected readonly c = SHARED_T.common;
  protected readonly t = T.window;
  protected readonly session = inject(CallSession);
  private readonly confirm = inject(Confirm);
  private readonly portal = inject(Portal);
  protected readonly teacher = inject(AuthService).role() === 'TEACHER';

  /** The time in the call, `m:ss`. */
  readonly elapsed = input('');

  /** The chat sheet: open, and the call goes on. */
  protected readonly chat = computed(
    () =>
      this.session.chatOpen() &&
      this.session.live() &&
      this.session.phase() !== 'connecting' &&
      !this.session.pip(),
  );
  /** The tile menu opens in the tab's document, so the floating window has none. */
  protected readonly moderation = computed(() => this.teacher && !this.session.pip());
  protected readonly canPip = pipSupported();
  private readonly mobile = injectMobile();
  /** One-click PiP prompt in the full tab while sharing screen (e.g. if browser activation expired). */
  protected readonly pipPrompt = computed(
    () => this.session.screen() && !this.session.pip() && this.canPip && !this.mobile(),
  );
  /** Compact indicator and stop-sharing action inside PiP while sharing the local screen. */
  protected readonly sharingInPip = computed(() => this.session.pip() && this.session.screen());
  protected readonly layout = computed(() =>
    stageLayout(this.session.participants(), { hideLocalScreen: this.session.pip() }),
  );
  protected readonly grid = computed(() =>
    gridSize(this.layout().tiles.length, this.mobile() || this.session.pip()),
  );
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private floating: Window | null = null;
  private destroyed = false;
  private openingPip = false;
  private autoPipAttempted = false;
  /** The pointer rests in the floating window: its title bar and controls fade out. */
  protected readonly idle = signal(false);
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // «Вернуть во вкладку» or leaving the call closes the floating window
    effect(() => {
      if (!this.session.pip()) {
        this.floating?.close();
      }
    });
    // Opening local screen sharing floats the call so the user keeps seeing participants
    let wasSharing = untracked(() => this.session.screen());
    effect(() => {
      const sharing = this.session.screen();
      if (!sharing) {
        this.autoPipAttempted = false;
      } else if (!wasSharing && !this.autoPipAttempted) {
        this.autoPipAttempted = true;
        untracked(() => {
          if (this.canPip && !this.mobile() && !this.session.pip()) {
            void this.float();
          }
        });
      }
      wasSharing = sharing;
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.idleTimer);
      this.floating?.close();
    });
  }

  /** A pointer move in the floating window shows its title bar and controls for 3 s (our decision). */
  protected wake(): void {
    if (!this.session.pip()) {
      return;
    }
    this.idle.set(false);
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.idle.set(true);
    }, IDLE_MS);
  }

  ngAfterViewInit(): void {
    this.title().nativeElement.focus();
  }

  async remove(person: CallParticipant): Promise<void> {
    const ok = await this.confirm.danger({
      header: T.tile.removeHeader,
      message: T.tile.removeMessage(person.name),
      acceptLabel: T.tile.removeAccept,
    });
    if (ok) {
      this.session.removeParticipant(person.id);
    }
  }

  /** Moves this window to a floating one; closing it brings the call back. */
  protected async float(): Promise<void> {
    if (this.floating !== null || this.openingPip || !this.canPip) {
      return;
    }
    if (this.session.screen()) {
      this.autoPipAttempted = true;
    }
    this.openingPip = true;
    const pip = await tryOpenPip(this.element, () => {
      this.floating = null;
      this.session.pip.set(false);
    });
    this.openingPip = false;
    if (pip === null) {
      return;
    }
    if (this.destroyed) {
      pip.close();
      return;
    }
    this.floating = pip;
    pip.document.title = `${this.session.target()?.title ?? ''} — ${this.portal.name()}`;
    this.session.pip.set(true);
  }

  protected escape(): void {
    if (this.session.phase() === 'ended') {
      this.session.close();
    }
  }
}
