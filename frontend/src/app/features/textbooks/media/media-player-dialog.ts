import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { Button } from 'primeng/button';
import { FileSaver } from '@shared/files/file-saver';
import { TbDialog } from '@shared/ui/dialog/dialog';
import { openedOnce } from '@shared/ui/dialog/opened-once';
import { EmptyState } from '@shared/ui/empty-state';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { Segment, SegmentGroup } from '@shared/ui/segment-group';
import { T } from '../i18n/texts';

/** Media formats supported by `MediaPlayerDialog`. */
export type MediaFormat = 'AUDIO' | 'VIDEO';

/** A portal audio or video file to play inside `MediaPlayerDialog`. */
export interface MediaItem {
  readonly title: string;
  readonly format: MediaFormat;
  /** Original filename for download; derived from `title` and MIME type when omitted. */
  readonly filename?: string;
  /** Authenticated blob loader (teacher file, student file, bound task/plan textbook). */
  readonly source: () => Observable<Blob>;
}

/** Supported playback speeds (`0.75×`–`2×`). */
export const MEDIA_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

const MEDIA_EXTENSIONS: Readonly<Record<string, string>> = {
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/x-ms-wma': 'wma',
  'audio/x-matroska': 'mka',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpg',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/x-matroska': 'mkv',
  'video/3gpp': '3gp',
};

/** «0:07», «12:40», «1:02:15». */
export function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = String(whole % 60).padStart(2, '0');
  return hours > 0
    ? `${String(hours)}:${String(minutes).padStart(2, '0')}:${secs}`
    : `${String(minutes)}:${secs}`;
}

/** Derives a safe download filename when the caller has only a title and blob MIME type. */
export function mediaFilename(title: string, contentType: string, format: MediaFormat): string {
  const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  const ext = MEDIA_EXTENSIONS[mime] ?? (format === 'AUDIO' ? 'mp3' : 'mp4');
  return `${title}.${ext}`;
}

/**
 * In-portal audio and video player dialog for teacher and student: loads the authenticated media
 * blob, renders native `<video controls>` or a seekable M3 audio player with `0.75×`–`2×` playback
 * speed and download, and falls back gracefully when the browser cannot decode the codec.
 */
@Component({
  selector: 'tb-media-player-dialog',
  imports: [Button, EmptyState, SegmentGroup, TbDialog, LoadStateView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (built()) {
      <tb-dialog
        kind="sheet"
        width="wide"
        [(visible)]="visible"
        [headline]="media()?.title ?? ''"
        [cancelLabel]="null"
      >
        <tb-load-state [state]="state" [what]="t.what" [compact]="true" (retry)="load()">
          @if (media(); as item) {
            @if (playbackError()) {
              <div role="alert">
                <tb-empty-state
                  icon="tb-i-warning"
                  [title]="t.unsupportedTitle"
                  [hint]="t.unsupportedHint"
                >
                  <p-button [label]="t.download" icon="tb-i tb-i-download" (onClick)="download()" />
                </tb-empty-state>
              </div>
            } @else if (blobUrl(); as url) {
              <div class="tb-media-player">
                @if (item.format === 'VIDEO') {
                  <video
                    #video
                    class="tb-media-player__video"
                    controls
                    playsinline
                    preload="metadata"
                    [src]="url"
                    [attr.aria-label]="t.videoLabel(item.title)"
                    (loadedmetadata)="applySpeed()"
                    (error)="onMediaError()"
                  ></video>
                } @else {
                  <div class="tb-media-player__audio">
                    <p-button
                      [icon]="playing() ? 'tb-i tb-i-pause' : 'tb-i tb-i-play_arrow'"
                      [rounded]="true"
                      [ariaLabel]="playing() ? t.pause : t.play"
                      (onClick)="toggleAudio()"
                    />
                    <input
                      type="range"
                      class="tb-media-player__track"
                      min="0"
                      step="0.1"
                      [max]="duration()"
                      [value]="currentTime()"
                      [style.--tb-media-progress]="progress()"
                      [attr.aria-label]="t.position"
                      [attr.aria-valuetext]="timeLabel()"
                      (input)="seekAudio($event)"
                    />
                    <span class="tb-media-player__time">{{ timeLabel() }}</span>
                  </div>
                  <audio
                    #audio
                    preload="metadata"
                    [src]="url"
                    [attr.aria-label]="t.audioLabel(item.title)"
                    (loadedmetadata)="onAudioMetadata()"
                    (durationchange)="onAudioMetadata()"
                    (timeupdate)="onAudioTimeUpdate()"
                    (play)="playing.set(true)"
                    (pause)="playing.set(false)"
                    (ended)="playing.set(false)"
                    (error)="onMediaError()"
                  ></audio>
                }

                <div class="tb-media-player__controls">
                  <tb-segment-group
                    [label]="t.speed"
                    [segments]="speedSegments"
                    [value]="speedValue()"
                    [outlined]="true"
                    [checkmark]="false"
                    (valueChange)="setSpeed($event)"
                  />
                  <p-button
                    [label]="t.download"
                    icon="tb-i tb-i-download"
                    severity="secondary"
                    (onClick)="download()"
                  />
                </div>
              </div>
            }
          }
        </tb-load-state>
      </tb-dialog>
    }
  `,
  styles: `
    .tb-media-player {
      display: flex;
      flex-direction: column;
      gap: var(--tb-space-4);
    }

    /* our decision (nested inside 28dp dialog): 16dp corners, tonal stage for video letterboxing */
    .tb-media-player__video {
      display: block;
      inline-size: 100%;
      max-block-size: min(60dvh, 28rem);
      border-radius: var(--tb-shape-lg);
      background: var(--p-md-surface-container-highest);
    }

    /* our decision (M3 publishes no audio player): tonal container with M3 linear progress track */
    .tb-media-player__audio {
      display: flex;
      align-items: center;
      gap: var(--tb-space-3);
      min-block-size: 3.5rem;
      padding: var(--tb-space-2) var(--tb-space-4) var(--tb-space-2) var(--tb-space-2);
      border-radius: var(--tb-shape-full);
      background: var(--p-md-surface-container-high);
      color: var(--p-md-on-surface);
    }

    .tb-media-player__track {
      flex: 1;
      min-inline-size: 4rem;
      block-size: 1.5rem;
      margin: 0;
      background: transparent;
      appearance: none;
      cursor: pointer;
    }

    .tb-media-player__track::-webkit-slider-runnable-track {
      block-size: 0.25rem;
      border-radius: var(--tb-shape-full);
      background: linear-gradient(
        to right,
        var(--p-md-primary) var(--tb-media-progress, 0%),
        var(--p-md-secondary-container) var(--tb-media-progress, 0%)
      );
    }

    .tb-media-player__track::-moz-range-track {
      block-size: 0.25rem;
      border-radius: var(--tb-shape-full);
      background: var(--p-md-secondary-container);
    }

    .tb-media-player__track::-moz-range-progress {
      block-size: 0.25rem;
      border-radius: var(--tb-shape-full);
      background: var(--p-md-primary);
    }

    .tb-media-player__track::-webkit-slider-thumb {
      inline-size: 0.25rem;
      block-size: 1rem;
      margin-block-start: calc(-1 * var(--tb-space-1-5));
      border: 0;
      border-radius: var(--tb-shape-full);
      background: var(--p-md-primary);
      appearance: none;
    }

    .tb-media-player__track::-moz-range-thumb {
      inline-size: 0.25rem;
      block-size: 1rem;
      border: 0;
      border-radius: var(--tb-shape-full);
      background: var(--p-md-primary);
    }

    .tb-media-player__track:focus-visible {
      outline: 2px solid var(--p-md-primary);
      outline-offset: 2px;
    }

    .tb-media-player__time {
      font: var(--tb-type-label-m);
      letter-spacing: var(--tb-tracking-label-m);
      font-variant-numeric: tabular-nums;
      color: var(--p-md-on-surface-variant);
      white-space: nowrap;
    }

    .tb-media-player__controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--tb-space-3);
    }
  `,
})
export class MediaPlayerDialog {
  protected readonly t = T.media;
  protected readonly speedSegments: readonly Segment<string>[] = MEDIA_SPEEDS.map((rate) => ({
    value: String(rate),
    label: T.media.speedValue(rate),
  }));
  private readonly fileSaver = inject(FileSaver);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model(false);
  readonly media = input<MediaItem | null>(null);
  protected readonly built = openedOnce(this.visible);

  protected readonly state = new LoadState();
  protected readonly blobUrl = signal<string | null>(null);
  protected readonly speed = signal<number>(1);
  protected readonly speedValue = computed(() => String(this.speed()));
  protected readonly playbackError = signal(false);
  protected readonly playing = signal(false);
  protected readonly currentTime = signal(0);
  protected readonly duration = signal(0);

  protected readonly timeLabel = computed(
    () => `${formatMediaTime(this.currentTime())} / ${formatMediaTime(this.duration())}`,
  );
  protected readonly progress = computed(() =>
    this.duration() > 0
      ? `${String(Math.min(100, (this.currentTime() / this.duration()) * 100))}%`
      : '0%',
  );

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly audioRef = viewChild<ElementRef<HTMLAudioElement>>('audio');

  private blob: Blob | null = null;
  private subscription: Subscription | null = null;
  private probing = false;

  constructor() {
    effect(() => {
      const open = this.visible();
      const item = this.media();
      untracked(() => {
        if (open && item !== null) {
          this.load();
        } else {
          this.stopAndRelease();
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.stopAndRelease();
    });
  }

  protected load(): void {
    const item = this.media();
    if (item === null) return;
    this.stopAndRelease();
    this.speed.set(1);
    this.playbackError.set(false);
    this.subscription = item
      .source()
      .pipe(this.state.track())
      .subscribe((blob) => {
        this.blob = blob;
        this.blobUrl.set(URL.createObjectURL(blob));
      });
  }

  protected setSpeed(rate: string): void {
    this.speed.set(Number(rate));
    this.applySpeed();
  }

  protected applySpeed(): void {
    const el = this.activeElement();
    if (el !== null) {
      el.playbackRate = this.speed();
    }
  }

  protected toggleAudio(): void {
    const audio = this.audioRef()?.nativeElement ?? null;
    if (audio === null) return;
    if (audio.paused) {
      audio.playbackRate = this.speed();
      audio.play().catch(() => {
        this.playing.set(false);
      });
    } else {
      audio.pause();
    }
  }

  protected seekAudio(event: Event): void {
    const audio = this.audioRef()?.nativeElement ?? null;
    if (audio === null || !(event.target instanceof HTMLInputElement)) return;
    const position = Number(event.target.value);
    audio.currentTime = position;
    this.currentTime.set(position);
  }

  protected onAudioMetadata(): void {
    const audio = this.audioRef()?.nativeElement ?? null;
    if (audio === null) return;
    audio.playbackRate = this.speed();
    if (Number.isFinite(audio.duration)) {
      this.duration.set(audio.duration);
      if (this.probing) {
        this.probing = false;
        audio.currentTime = 0;
      }
    } else if (!this.probing && audio.duration === Infinity) {
      this.probing = true;
      audio.currentTime = Number.MAX_SAFE_INTEGER;
    }
  }

  protected onAudioTimeUpdate(): void {
    const audio = this.audioRef()?.nativeElement ?? null;
    if (audio !== null && !this.probing) {
      this.currentTime.set(audio.currentTime);
    }
  }

  protected onMediaError(): void {
    this.pauseActive();
    this.playbackError.set(true);
  }

  protected download(): void {
    const item = this.media();
    if (item === null || this.blob === null) return;
    const name = item.filename ?? mediaFilename(item.title, this.blob.type, item.format);
    this.fileSaver.save(this.blob, name);
  }

  private activeElement(): HTMLMediaElement | null {
    return this.videoRef()?.nativeElement ?? this.audioRef()?.nativeElement ?? null;
  }

  private pauseActive(): void {
    const el = this.activeElement();
    if (el !== null && !el.paused) {
      el.pause();
    }
    this.playing.set(false);
  }

  private stopAndRelease(): void {
    this.pauseActive();
    this.subscription?.unsubscribe();
    this.subscription = null;
    const url = this.blobUrl();
    if (url !== null) {
      URL.revokeObjectURL(url);
      this.blobUrl.set(null);
    }
    this.blob = null;
    this.probing = false;
    this.currentTime.set(0);
    this.duration.set(0);
    this.playbackError.set(false);
  }
}
