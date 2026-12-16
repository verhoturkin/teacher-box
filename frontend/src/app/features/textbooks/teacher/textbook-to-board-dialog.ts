import { openedOnce } from '@shared/ui/dialog/opened-once';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { InputText } from 'primeng/inputtext';
import { EmbedMaterial, ToBoardDialog, portalMediaEmbedUrl } from '@features/boards/parts';
import { textbookPageUrl } from '../data-access/textbooks-api';
import { TextbookFormat, isMediaFormat } from '../data-access/textbooks.models';
import { MAX_BOARD_PAGES, parsePages } from '../page-ranges';
import { T } from '../i18n/texts';
import { PagePickerDialog } from '../viewer/page-picker-dialog';

/** The textbook whose pages go on a board. */
export interface BoardTextbook {
  readonly id: string;
  readonly title: string;
  readonly format: TextbookFormat;
  readonly pageCount: number | null;
}

/**
 * «На доску» for a textbook (ADR-0033): the pages of a PDF (the given ones preselected, the first page by
 * default) or an image, as pictures in a frame on an Excalidraw board. A Word file has no pictures.
 */
@Component({
  selector: 'tb-textbook-to-board-dialog',
  imports: [FormsModule, Button, InputText, ToBoardDialog, PagePickerDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (built()) {
      <tb-to-board-dialog
        [(visible)]="visible"
        [title]="textbook()?.title ?? ''"
        [pages]="material()"
        [embed]="embed()"
        [students]="students()"
      >
        @if (multiPage()) {
          <div class="tb-field tb-textbook-pages">
            <label for="board-pages">{{ t.pages }}</label>
            <div class="tb-textbook-pages__row">
              <input
                pInputText
                id="board-pages"
                [ngModel]="pagesText()"
                (ngModelChange)="pagesText.set($event)"
                [placeholder]="t.pagesPlaceholder"
                autocomplete="off"
                [attr.aria-invalid]="parsed() === null"
                aria-describedby="board-pages-hint"
              />
              @if (allowVisualPicker()) {
                <p-button
                  type="button"
                  icon="tb-i tb-i-grid_view"
                  [label]="t.pickVisually"
                  severity="secondary"
                  (onClick)="pickerVisible.set(true)"
                />
              }
            </div>
            <small
              id="board-pages-hint"
              [class]="parsed() === null ? 'tb-field__error' : 'tb-hint'"
            >
              {{ pagesHint() }}
            </small>
          </div>
        }
      </tb-to-board-dialog>

      @if (allowVisualPicker() && multiPage() && textbook(); as book) {
        <tb-page-picker-dialog
          [(visible)]="pickerVisible"
          [textbookId]="book.id"
          [title]="book.title"
          [pageCount]="book.pageCount"
          [initialPages]="pagesText()"
          [maxPages]="maxBoardPages"
          (picked)="pagesText.set($event)"
        />
      }
    }
  `,
  styles: `
    .tb-textbook-pages {
      margin-bottom: var(--tb-space-3);
    }

    .tb-textbook-pages__row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--tb-space-2);
    }

    .tb-textbook-pages__row input {
      flex: 1 1 10rem;
      min-width: 0;
    }
  `,
})
export class TextbookToBoardDialog {
  protected readonly t = T.toBoard;
  protected readonly maxBoardPages = MAX_BOARD_PAGES;
  readonly visible = model(false);
  /** Built when first opened (`openedOnce`): hidden, its form is not built with the page. */
  protected readonly built = openedOnce(this.visible);
  readonly textbook = input<BoardTextbook | null>(null);
  /** The students of an assignment: only their boards; `null` — every board. */
  readonly students = input<readonly string[] | null>(null);
  /** Pages to start with, e.g. those bound to an assignment; the first page when none. */
  readonly initialPages = input<string | null>(null);
  /** Whether to show the visual page-picker button and dialog; hidden when opened from the PDF viewer. */
  readonly allowVisualPicker = input(true);

  readonly pagesText = signal('1');
  protected readonly pickerVisible = signal(false);

  /** A PDF of more than one page: the teacher chooses the pages. */
  protected readonly multiPage = computed(() => {
    const textbook = this.textbook();
    return textbook?.format === 'PDF' && (textbook.pageCount ?? 0) > 1;
  });
  protected readonly parsed = computed(() =>
    this.multiPage()
      ? parsePages(this.pagesText(), this.textbook()?.pageCount ?? null)
      : { pages: [1], text: '1' },
  );
  protected readonly pagesHint = computed(() => {
    const count = this.textbook()?.pageCount ?? 0;
    return this.parsed() === null
      ? T.toBoard.pagesInvalid(count, MAX_BOARD_PAGES)
      : T.toBoard.pagesHint(count);
  });
  /** The pictures of the chosen pages; none while the pages are wrong. */
  readonly material = computed(() => {
    const textbook = this.textbook();
    const parsed = this.parsed();
    if (textbook === null || (textbook.format !== 'PDF' && textbook.format !== 'IMAGE')) {
      return null;
    }
    return {
      title: this.multiPage()
        ? T.toBoard.title(textbook.title, parsed?.text ?? '')
        : textbook.title,
      mode: 'pages' as const,
      pictures: (parsed?.pages ?? []).map((page) => textbookPageUrl(textbook.id, page)),
    };
  });
  /** An audio or video embed for `AUDIO` and `VIDEO` materials; `null` for other formats. */
  readonly embed = computed<EmbedMaterial | null>(() => {
    const textbook = this.textbook();
    if (textbook === null || !isMediaFormat(textbook.format)) {
      return null;
    }
    const mediaKind = textbook.format === 'AUDIO' ? 'audio' : 'video';
    return {
      title: textbook.title,
      mode: 'embed',
      url: portalMediaEmbedUrl(textbook.id, mediaKind),
      mediaKind,
    };
  });

  constructor() {
    effect(() => {
      if (this.visible()) {
        const initial = this.initialPages();
        untracked(() => {
          this.pagesText.set(initial ?? '1');
          this.pickerVisible.set(false);
        });
      } else {
        untracked(() => {
          this.pickerVisible.set(false);
        });
      }
    });
  }
}
