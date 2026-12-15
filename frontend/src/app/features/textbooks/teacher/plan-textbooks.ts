import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { ListRow } from '@shared/ui/list-row';
import { TextbooksApi } from '../data-access/textbooks-api';
import { PickedTextbook, isMediaFormat } from '../data-access/textbooks.models';
import { T } from '../i18n/texts';
import { MediaItem, MediaPlayerDialog } from '../media/media-player-dialog';
import { firstPage } from '../page-ranges';
import { TEXTBOOK_KIND_ICONS, TEXTBOOK_KIND_LABELS } from '../textbooks-labels';
import { PagePickerDialog } from '../viewer/page-picker-dialog';

/** «Учебник · с. 12-14», «Рабочая тетрадь · весь учебник», or «Аудио» / «Видео». */
function pagesText(textbook: PickedTextbook): string {
  if (isMediaFormat(textbook.format)) {
    return TEXTBOOK_KIND_LABELS[textbook.kind];
  }
  return [
    TEXTBOOK_KIND_LABELS[textbook.kind],
    textbook.pages === null ? T.planEditor.whole : T.planEditor.pages(textbook.pages),
  ].join(' · ');
}

/** The textbooks of a lesson plan with their pages: the pages change, a textbook goes. */
@Component({
  selector: 'tb-plan-textbooks',
  imports: [ListRow, RouterLink, Button, Tooltip, MediaPlayerDialog, PagePickerDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (textbooks().length > 0) {
      <ul class="tb-list" [attr.aria-label]="t.textbooks">
        @for (textbook of textbooks(); track textbook.textbookId) {
          <li tbListRow>
            <span class="tb-list__lead" aria-hidden="true"
              ><i [class]="icons[textbook.kind]"></i
            ></span>
            <div class="tb-list__text">
              @if (textbook.format === 'PDF') {
                <a
                  class="tb-list__title tb-list__link"
                  [routerLink]="['/teacher/textbooks', textbook.textbookId]"
                  [queryParams]="pageParams(textbook)"
                  target="_blank"
                  rel="noopener"
                  [attr.aria-label]="t.open(textbook.title)"
                >
                  {{ textbook.title }}
                </a>
              } @else if (isMedia(textbook)) {
                <button
                  type="button"
                  class="tb-list__title tb-link-button"
                  [attr.aria-label]="t.open(textbook.title)"
                  (click)="openMedia(textbook)"
                >
                  {{ textbook.title }}
                </button>
              } @else {
                <span class="tb-list__title">{{ textbook.title }}</span>
              }
              <span class="tb-list__supporting">{{ details(textbook) }}</span>
            </div>
            <div class="tb-list__trail tb-list__trail--icons">
              @if (canPickVisually(textbook)) {
                <p-button
                  icon="tb-i tb-i-grid_view"
                  [text]="true"
                  [rounded]="true"
                  severity="secondary"
                  [pTooltip]="t.pickPagesVisually(textbook.title)"
                  [ariaLabel]="t.pickPagesVisually(textbook.title)"
                  (onClick)="openPicker(textbook)"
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
          </li>
        }
      </ul>

      @if (picking(); as book) {
        <tb-page-picker-dialog
          [(visible)]="pickerVisible"
          [textbookId]="book.textbookId"
          [title]="book.title"
          [pageCount]="book.pageCount"
          [initialPages]="book.pages ?? ''"
          (picked)="onPagesPicked($event)"
        />
      }
      <tb-media-player-dialog [(visible)]="mediaVisible" [media]="playingMedia()" />
    }
  `,
})
export class PlanTextbooks {
  protected readonly t = T.planEditor;
  protected readonly icons = TEXTBOOK_KIND_ICONS;
  protected readonly details = pagesText;
  private readonly api = inject(TextbooksApi);

  readonly textbooks = input.required<readonly PickedTextbook[]>();
  readonly edit = output<PickedTextbook>();
  readonly pagesPicked = output<PickedTextbook>();
  readonly remove = output<PickedTextbook>();

  protected readonly picking = signal<PickedTextbook | null>(null);
  protected readonly pickerVisible = signal(false);
  protected readonly playingMedia = signal<MediaItem | null>(null);
  protected readonly mediaVisible = signal(false);

  protected isMedia(textbook: PickedTextbook): boolean {
    return isMediaFormat(textbook.format);
  }

  protected openMedia(textbook: PickedTextbook): void {
    if (!isMediaFormat(textbook.format)) return;
    this.playingMedia.set({
      title: textbook.title,
      format: textbook.format,
      source: () => this.api.file(textbook.textbookId),
    });
    this.mediaVisible.set(true);
  }

  protected canPickVisually(textbook: PickedTextbook): boolean {
    return textbook.format === 'PDF' && (textbook.pageCount ?? 0) > 1;
  }

  protected openPicker(textbook: PickedTextbook): void {
    this.picking.set(textbook);
    this.pickerVisible.set(true);
  }

  protected onPagesPicked(ranges: string): void {
    const book = this.picking();
    if (book === null) return;
    this.pagesPicked.emit({ ...book, pages: ranges === '' ? null : ranges });
  }

  protected pageParams(textbook: PickedTextbook): { page?: number } {
    const page = firstPage(textbook.pages);
    return page === null ? {} : { page };
  }
}
