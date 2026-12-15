import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { Router } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Button } from 'primeng/button';
import { Menu } from 'primeng/menu';
import { AuthService } from '@core/auth/auth.service';
import { injectMobile } from '@core/layout/mobile';
import { ButtonAttributes } from '@shared/ui/button-attributes';
import { NavBadge } from '@core/layout/nav-badge';
import { CallDevices, DeviceList } from './call-devices';
import { AudioProcessing } from './call-engine';
import { pipSupported } from './call-pip';
import { CallSession } from './call-session';
import { CallStatsDialog } from './call-stats-dialog';
import { T } from '../i18n/texts';

/**
 * The buttons of a call (M3 Expressive toolbar): microphone and camera toggles (error-coloured while
 * off), screen sharing, chat, devices, picture-in-picture and the red «Выйти»; no tooltips, the labels
 * are for screen readers. The compact set is for the floating window.
 */
@Component({
  selector: 'tb-call-controls',
  imports: [Button, Menu, ButtonAttributes, CallStatsDialog, NavBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Global class names, loaded with the call (design-system «Where it lives»)
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['./call-button.scss', './call-controls.scss'],
  host: { class: 'tb-call-controls', role: 'toolbar', '[attr.aria-label]': 't.toolbar' },
  template: `
    <p-button
      [styleClass]="toggleClass(session.microphone())"
      [icon]="session.microphone() ? 'tb-i tb-i-mic' : 'tb-i tb-i-mic_off'"
      [rounded]="true"
      [severity]="session.microphone() ? 'secondary' : 'danger'"
      [ariaLabel]="t.microphone"
      [tbAttributes]="{ 'aria-pressed': session.microphone() ? 'true' : 'false' }"
      [disabled]="!connected()"
      (onClick)="session.toggleMicrophone()"
    />
    <p-button
      [styleClass]="toggleClass(session.camera())"
      [icon]="session.camera() ? 'tb-i tb-i-videocam' : 'tb-i tb-i-videocam_off'"
      [rounded]="true"
      [severity]="session.camera() ? 'secondary' : 'danger'"
      [ariaLabel]="t.camera"
      [tbAttributes]="{ 'aria-pressed': session.camera() ? 'true' : 'false' }"
      [disabled]="!connected()"
      (onClick)="session.toggleCamera()"
    />
    @if (!compact()) {
      @if (canShare && !mobile()) {
        <p-button
          [styleClass]="'tb-call-button' + (session.screen() ? ' tb-call-button--active' : '')"
          icon="tb-i tb-i-present_to_all"
          [rounded]="true"
          [severity]="session.screen() ? undefined : 'secondary'"
          [ariaLabel]="t.screen"
          [tbAttributes]="{ 'aria-pressed': session.screen() ? 'true' : 'false' }"
          [disabled]="!connected()"
          (onClick)="toggleScreen()"
        />
      }
      <span class="tb-call-controls__badged">
        <p-button
          [styleClass]="'tb-call-button' + (session.chatOpen() ? ' tb-call-button--active' : '')"
          icon="tb-i tb-i-chat"
          [rounded]="true"
          [severity]="session.chatOpen() ? undefined : 'secondary'"
          [ariaLabel]="session.unread() > 0 ? t.chatUnread(session.unread()) : t.chat"
          [tbAttributes]="{ 'aria-pressed': session.chatOpen() ? 'true' : 'false' }"
          [disabled]="!connected()"
          (onClick)="session.toggleChat()"
        />
        @if (session.unread() > 0) {
          <tb-nav-badge [count]="session.unread()" />
        }
      </span>
      <p-button
        styleClass="tb-call-button"
        icon="tb-i tb-i-settings"
        [rounded]="true"
        severity="secondary"
        [ariaLabel]="t.settings"
        [tbAttributes]="{ 'aria-haspopup': 'menu', 'aria-expanded': menuOpen() ? 'true' : 'false' }"
        [disabled]="!connected()"
        (onClick)="openDevices($event, menu)"
      />
      <p-menu
        #menu
        [model]="deviceItems()"
        [popup]="true"
        appendTo="body"
        [baseZIndex]="menuLayer"
        styleClass="tb-call-menu"
        (onShow)="menuOpen.set(true)"
        (onHide)="menuOpen.set(false)"
      />
      @if (statsOpen()) {
        <tb-call-stats-dialog (closed)="statsOpen.set(false)" />
      }
      @if (canPip && !mobile()) {
        <p-button
          styleClass="tb-call-button"
          icon="tb-i tb-i-picture_in_picture_alt"
          [rounded]="true"
          severity="secondary"
          [ariaLabel]="t.pip"
          (onClick)="pictureInPicture.emit()"
        />
      }
    } @else {
      @if (session.screen()) {
        <p-button
          styleClass="tb-call-button tb-call-button--active"
          icon="tb-i tb-i-present_to_all"
          [rounded]="true"
          [ariaLabel]="t.stopScreen"
          [tbAttributes]="{ 'aria-pressed': 'true' }"
          [disabled]="!connected()"
          (onClick)="session.toggleScreen()"
        />
      }
      <span class="tb-call-controls__badged">
        <p-button
          styleClass="tb-call-button"
          icon="tb-i tb-i-open_in_full"
          [rounded]="true"
          severity="secondary"
          [ariaLabel]="
            session.unread() > 0 ? t.back + '. ' + t.chatUnread(session.unread()) : t.back
          "
          (onClick)="session.back()"
        />
        @if (session.unread() > 0) {
          <tb-nav-badge [count]="session.unread()" />
        }
      </span>
    }
    <p-button
      styleClass="tb-call-button tb-call-button--leave"
      icon="tb-i tb-i-call_end"
      [rounded]="true"
      severity="danger"
      [ariaLabel]="t.leave"
      (onClick)="session.leave()"
    />
  `,
})
export class CallControls {
  protected readonly t = T.controls;
  protected readonly session = inject(CallSession);
  private readonly devices = inject(CallDevices);
  private readonly router = inject(Router);
  private readonly teacher = inject(AuthService).role() === 'TEACHER';

  /** The floating window: microphone, camera, back to the tab, leave. */
  readonly compact = input(false);
  /** «Поверх других окон» was pressed: the call window moves to a floating window. */
  readonly pictureInPicture = output();

  protected readonly canShare = this.devices.canShareScreen();
  protected readonly canPip = pipSupported();
  /** Phones share no screen, and the toolbar keeps to one line. */
  protected readonly mobile = injectMobile();
  protected readonly connected = computed(() => this.session.phase() === 'connected');
  protected readonly menuOpen = signal(false);
  protected readonly statsOpen = signal(false);
  /** PrimeNG menus start at z-index 1000, under the call window (1050 in `styles.scss`). */
  protected readonly menuLayer = 100;
  private readonly deviceList = signal<DeviceList>({ microphones: [], cameras: [] });

  protected readonly deviceItems = computed<MenuItem[]>(() => {
    const list = this.deviceList();
    const media = this.session.media();
    const group = (
      label: string,
      kind: 'audioinput' | 'videoinput',
      devices: readonly MediaDeviceInfo[],
      chosen: string | null,
    ): MenuItem => ({
      label,
      items:
        devices.length === 0
          ? [{ label: T.controls.notFound, disabled: true }]
          : devices.map((device, index) => {
              const selected = chosen === null ? index === 0 : chosen === device.deviceId;
              return {
                label: device.label || `${label} ${String(index + 1)}`,
                icon: selected ? 'tb-i tb-i-check' : 'tb-i tb-call-menu__blank',
                styleClass: selected ? 'tb-menu-item--selected' : undefined,
                command: () => {
                  void this.session.switchDevice(kind, device.deviceId);
                },
              };
            }),
    });
    const processing = this.session.audioProcessing();
    const toggle = (label: string, key: keyof AudioProcessing): MenuItem => ({
      label,
      icon: processing[key] ? 'tb-i tb-i-check' : 'tb-i tb-call-menu__blank',
      styleClass: processing[key] ? 'tb-menu-item--selected' : undefined,
      command: () => {
        void this.session.setAudioProcessing({ ...processing, [key]: !processing[key] });
      },
    });
    // The student's boards of Materials in a new tab (route, no `boards` import: ADR-0058); the search
    // there matches the student's name. shortcut: two students with one name show both, rare.
    const boards: MenuItem[] = this.teacher
      ? [
          {
            label: T.controls.studentBoard,
            items: this.session.others().map((person) => ({
              label: person.name,
              icon: 'tb-i tb-i-open_in_new',
              command: () => {
                const url = this.router.serializeUrl(
                  this.router.createUrlTree(['/teacher/materials'], {
                    queryParams: { tab: 'boards', q: person.name },
                  }),
                );
                window.open(url, '_blank', 'noopener');
              },
            })),
          },
        ].filter((item) => item.items.length > 0)
      : [];
    return [
      ...boards,
      group(T.controls.microphone, 'audioinput', list.microphones, media.microphoneId),
      group(T.controls.camera, 'videoinput', list.cameras, media.cameraId),
      {
        label: T.controls.processing,
        items: [
          toggle(T.controls.echo, 'echoCancellation'),
          toggle(T.controls.noise, 'noiseSuppression'),
          toggle(T.controls.gain, 'autoGainControl'),
        ],
      },
      {
        label: T.controls.network,
        items: [
          {
            label: T.controls.stats,
            icon: 'tb-i tb-i-bar_chart',
            command: () => {
              this.statsOpen.set(true);
            },
          },
        ],
      },
    ];
  });

  protected toggleClass(on: boolean): string {
    return on ? 'tb-call-button' : 'tb-call-button tb-call-button--off';
  }

  protected async toggleScreen(): Promise<void> {
    const wasSharing = this.session.screen();
    await this.session.toggleScreen();
    if (!wasSharing && this.session.screen() && this.canPip && !this.mobile()) {
      this.pictureInPicture.emit();
    }
  }

  protected openDevices(event: Event, menu: Menu): void {
    const target = event.currentTarget;
    void this.devices.list().then((list) => {
      this.deviceList.set(list);
      menu.show({ currentTarget: target });
    });
  }
}
