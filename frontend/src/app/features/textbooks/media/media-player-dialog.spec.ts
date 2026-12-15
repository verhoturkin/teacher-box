import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { FileSaver } from '@shared/files/file-saver';
import { bodyText, buttonByText, requireElement } from '@testing/dom';
import { testProviders } from '@testing/setup';
import {
  MediaItem,
  MediaPlayerDialog,
  formatMediaTime,
  mediaFilename,
} from './media-player-dialog';

describe('MediaPlayerDialog', () => {
  let fixture: ComponentFixture<MediaPlayerDialog>;
  let saved: { blob: Blob; name: string }[];
  let createdUrls: string[];
  let revokedUrls: string[];

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [MediaPlayerDialog], providers: testProviders() });
    saved = [];
    createdUrls = [];
    revokedUrls = [];
    vi.spyOn(TestBed.inject(FileSaver), 'save').mockImplementation((blob, name) => {
      saved.push({ blob, name });
    });
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const url = `blob:media-${String(createdUrls.length + 1)}`;
      createdUrls.push(url);
      return url;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revokedUrls.push(url);
    });
    fixture = TestBed.createComponent(MediaPlayerDialog);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
  });

  async function open(media: MediaItem): Promise<void> {
    fixture.componentRef.setInput('media', media);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
  }

  it('formats timestamps and derives fallback filenames', () => {
    expect(formatMediaTime(0)).toBe('0:00');
    expect(formatMediaTime(7)).toBe('0:07');
    expect(formatMediaTime(125)).toBe('2:05');
    expect(formatMediaTime(3725)).toBe('1:02:05');
    expect(formatMediaTime(-5)).toBe('0:00');
    expect(formatMediaTime(Number.NaN)).toBe('0:00');
    expect(formatMediaTime(Number.POSITIVE_INFINITY)).toBe('0:00');

    expect(mediaFilename('Урок 1', 'audio/mpeg', 'AUDIO')).toBe('Урок 1.mp3');
    expect(mediaFilename('Урок 1', 'video/mp4; codecs="avc1"', 'VIDEO')).toBe('Урок 1.mp4');
    expect(mediaFilename('Урок 1', 'application/octet-stream', 'AUDIO')).toBe('Урок 1.mp3');
    expect(mediaFilename('Урок 1', 'application/octet-stream', 'VIDEO')).toBe('Урок 1.mp4');
  });

  it('plays video, switches playback speed, downloads and pauses on close', async () => {
    const blob = new Blob(['mp4'], { type: 'video/mp4' });
    await open({
      title: 'Разбор задачи',
      format: 'VIDEO',
      filename: 'lesson.mp4',
      source: () => of(blob),
    });

    expect(bodyText()).toContain('Разбор задачи');
    const video = requireElement(document.body, 'video', HTMLVideoElement);
    expect(video.getAttribute('src')).toBe('blob:media-1');
    expect(video.controls).toBe(true);
    expect(video.getAttribute('aria-label')).toBe('Видео: Разбор задачи');

    const pause = vi.spyOn(video, 'pause').mockImplementation(() => undefined);
    Object.defineProperty(video, 'paused', { value: false, configurable: true });

    buttonByText(document.body, '1.5×').click();
    await fixture.whenStable();
    expect(video.playbackRate).toBe(1.5);
    expect(buttonByText(document.body, '1.5×').getAttribute('aria-pressed')).toBe('true');

    video.dispatchEvent(new Event('loadedmetadata'));
    expect(video.playbackRate).toBe(1.5);

    buttonByText(document.body, 'Скачать').click();
    expect(saved).toEqual([{ blob, name: 'lesson.mp4' }]);

    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();
    expect(pause).toHaveBeenCalled();
    expect(revokedUrls).toEqual(['blob:media-1']);
  });

  it('plays audio with seeking, play/pause, speed switching and Infinity duration probing', async () => {
    const blob = new Blob(['mp3'], { type: 'audio/mpeg' });
    await open({
      title: 'Аудирование 1',
      format: 'AUDIO',
      source: () => of(blob),
    });

    const audio = requireElement(document.body, 'audio', HTMLAudioElement);
    expect(audio.getAttribute('src')).toBe('blob:media-1');
    expect(audio.getAttribute('aria-label')).toBe('Аудио: Аудирование 1');

    const play = vi.spyOn(audio, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(audio, 'pause').mockImplementation(() => undefined);
    Object.defineProperty(audio, 'paused', { value: true, configurable: true });

    buttonByText(document.body, '1.25×').click();
    await fixture.whenStable();
    expect(audio.playbackRate).toBe(1.25);

    // Toggle play
    const playBtn = requireElement(
      document.body,
      'button[aria-label="Воспроизвести"]',
      HTMLButtonElement,
    );
    playBtn.click();
    expect(play).toHaveBeenCalled();
    audio.dispatchEvent(new Event('play'));
    await fixture.whenStable();

    // Toggle pause
    Object.defineProperty(audio, 'paused', { value: false, configurable: true });
    requireElement(document.body, 'button[aria-label="Пауза"]', HTMLButtonElement).click();
    expect(pause).toHaveBeenCalled();
    audio.dispatchEvent(new Event('pause'));
    await fixture.whenStable();

    // Infinity duration probe → finite duration
    Object.defineProperty(audio, 'duration', {
      value: Number.POSITIVE_INFINITY,
      configurable: true,
    });
    audio.dispatchEvent(new Event('loadedmetadata'));
    Object.defineProperty(audio, 'duration', { value: 90, configurable: true });
    audio.dispatchEvent(new Event('durationchange'));
    await fixture.whenStable();
    expect(bodyText()).toContain('0:00 / 1:30');

    // Seek via range input
    const range = requireElement(document.body, 'input[type="range"]', HTMLInputElement);
    range.value = '45';
    range.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(audio.currentTime).toBe(45);
    expect(bodyText()).toContain('0:45 / 1:30');

    // Timeupdate
    audio.currentTime = 50;
    audio.dispatchEvent(new Event('timeupdate'));
    await fixture.whenStable();
    expect(bodyText()).toContain('0:50 / 1:30');

    // Download derives filename from title + blob MIME
    buttonByText(document.body, 'Скачать').click();
    expect(saved).toEqual([{ blob, name: 'Аудирование 1.mp3' }]);
  });

  it('shows an unsupported-format fallback with download when playback errors', async () => {
    const blob = new Blob(['avi'], { type: 'video/x-msvideo' });
    await open({
      title: 'Старая запись',
      format: 'VIDEO',
      filename: 'old.avi',
      source: () => of(blob),
    });

    const video = requireElement(document.body, 'video', HTMLVideoElement);
    video.dispatchEvent(new Event('error'));
    await fixture.whenStable();

    expect(bodyText()).toContain('Не удалось воспроизвести этот формат в браузере');
    expect(document.body.querySelector('video')).toBeNull();

    buttonByText(document.body, 'Скачать').click();
    expect(saved).toEqual([{ blob, name: 'old.avi' }]);
  });

  it('retries loading when the initial blob request fails', async () => {
    let attempts = 0;
    const blob = new Blob(['mp3'], { type: 'audio/mpeg' });
    await open({
      title: 'Запись',
      format: 'AUDIO',
      source: () => {
        attempts += 1;
        return attempts === 1 ? throwError(() => new Error('network')) : of(blob);
      },
    });

    expect(attempts).toBe(1);
    buttonByText(document.body, 'Повторить').click();
    await fixture.whenStable();
    expect(attempts).toBe(2);
    expect(document.body.querySelector('audio')).not.toBeNull();
  });
});
