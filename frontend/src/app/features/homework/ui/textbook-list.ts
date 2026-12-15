import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { ListRow } from '@shared/ui/list-row';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import {
  MediaItem,
  MediaPlayerDialog,
  TEXTBOOK_KIND_ICONS,
  TEXTBOOK_KIND_LABELS,
  isMediaFormat,
} from '@features/textbooks/parts';
import { BoundTextbook } from '../data-access/homework.models';
import { T } from '../i18n/texts';

/** «Учебник · с. 12-14», «Учебник · весь учебник», or «Аудио · Английский». */
export function boundPagesText(textbook: BoundTextbook): string {
  return [
    TEXTBOOK_KIND_LABELS[textbook.kind],
    textbook.courseName,
    isMediaFormat(textbook.format)
      ? null
      : textbook.pages === null
        ? T.textbooks.whole
        : T.textbooks.pages(textbook.pages),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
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

/** The name to save the student's download under: «Spotlight 5 (с. 12-14).pdf». */
export function boundTextbookFilename(textbook: BoundTextbook, contentType: string): string {
  const extension = EXTENSIONS[contentType.split(';')[0]?.trim() ?? ''] ?? 'pdf';
  const pages =
    textbook.pages !== null && extension === 'pdf' ? ` (${T.textbooks.pages(textbook.pages)})` : '';
  return `${textbook.title}${pages}.${extension}`;
}

/**
 * Textbooks of an assignment (ADR-0033). The student downloads the bound pages; the teacher changes the
 * pages, unbinds and puts the pages on a board. The title opens the textbook for both.
 */
@Component({
  selector: 'tb-textbook-list',
  imports: [ListRow, Button, Tooltip, MediaPlayerDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (textbooks().length > 0) {
      <ul class="tb-list tb-textbook-list" [attr.aria-label]="t.list">
        @for (textbook of textbooks(); track textbook.textbookId) {
          <li tbListRow>
            <span class="tb-list__lead" aria-hidden="true"
              ><i [class]="icons[textbook.kind]"></i
            ></span>
            <div class="tb-list__text">
              @if (openable() || downloadable() || editable()) {
                <button
                  type="button"
                  class="tb-list__title tb-link-button"
                  [attr.aria-label]="t.open(textbook.title)"
                  (click)="onOpen(textbook)"
                >
                  {{ textbook.title }}
                </button>
              } @else {
                <span class="tb-list__title">{{ textbook.title }}</span>
              }
              <span class="tb-list__supporting">{{ details(textbook) }}</span>
            </div>
            @if (downloadable()) {
              <div class="tb-list__trail tb-list__trail--icons">
                <p-button
                  icon="tb-i tb-i-download"
                  [text]="true"
                  [rounded]="true"
                  severity="secondary"
                  [pTooltip]="t.download(textbook.title)"
                  [ariaLabel]="t.download(textbook.title)"
                  (onClick)="download.emit(textbook)"
                />
              </div>
            }
            @if (editable()) {
              <div class="tb-list__trail tb-list__trail--icons">
                @if (withBoard() && (textbook.format === 'PDF' || textbook.format === 'IMAGE')) {
                  <p-button
                    icon="tb-i tb-i-co_present"
                    [text]="true"
                    [rounded]="true"
                    severity="secondary"
                    [pTooltip]="t.toBoard(textbook.title)"
                    [ariaLabel]="t.toBoard(textbook.title)"
                    (onClick)="toBoard.emit(textbook)"
                  />
                }
                <p-button
                  icon="tb-i tb-i-edit"
                  [text]="true"
                  [rounded]="true"
                  severity="secondary"
                  [pTooltip]="t.editPages(textbook.title)"
                  [ariaLabel]="t.editPages(textbook.title)"
                  (onClick)="edit.emit(textbook)"
                />
                <p-button
                  icon="tb-i tb-i-close"
                  [text]="true"
                  [rounded]="true"
                  severity="danger"
                  [pTooltip]="t.unbind(textbook.title)"
                  [ariaLabel]="t.unbind(textbook.title)"
                  (onClick)="remove.emit(textbook)"
                />
              </div>
            }
          </li>
        }
      </ul>
      <tb-media-player-dialog [(visible)]="mediaVisible" [media]="playingMedia()" />
    }
  `,
  styles: `
    /* like the files above it: apart from the button under it */
    .tb-textbook-list {
      margin: var(--tb-space-2) 0;
    }
  `,
})
export class TextbookList {
  protected readonly t = T.textbooks;
  readonly textbooks = input.required<readonly BoundTextbook[]>();
  /** The title opens the textbook (the teacher's assignment page, without `editable` or `downloadable`). */
  readonly openable = input(false);
  /**
   * The student: a tap on the title opens the bound pages, the button saves them. The teacher (`editable`) opens
   * the textbook by its title too.
   */
  readonly downloadable = input(false);
  /** The teacher: put the pages on a board, change them, unbind. */
  readonly editable = input(false);
  /** The teacher's «На доску» beside the pages; the editor has none. */
  readonly withBoard = input(true);
  /** Authenticated blob loader for in-portal playback of `AUDIO`/`VIDEO` items. */
  readonly mediaLoader = input<((textbook: BoundTextbook) => Observable<Blob>) | null>(null);
  readonly opened = output<BoundTextbook>();
  readonly download = output<BoundTextbook>();
  readonly edit = output<BoundTextbook>();
  readonly remove = output<BoundTextbook>();
  readonly toBoard = output<BoundTextbook>();

  protected readonly icons = TEXTBOOK_KIND_ICONS;
  protected readonly details = boundPagesText;
  protected readonly playingMedia = signal<MediaItem | null>(null);
  protected readonly mediaVisible = signal(false);

  protected onOpen(textbook: BoundTextbook): void {
    const loader = this.mediaLoader();
    if (loader !== null && isMediaFormat(textbook.format)) {
      this.playingMedia.set({
        title: textbook.title,
        format: textbook.format,
        source: () => loader(textbook),
      });
      this.mediaVisible.set(true);
      return;
    }
    this.opened.emit(textbook);
  }
}
