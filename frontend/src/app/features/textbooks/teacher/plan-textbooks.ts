import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';
import { ListRow } from '@shared/ui/list-row';
import { PickedTextbook } from '../data-access/textbooks.models';
import { T } from '../i18n/texts';
import { firstPage } from '../page-ranges';
import { TEXTBOOK_KIND_ICONS, TEXTBOOK_KIND_LABELS } from '../textbooks-labels';
import { PagePickerDialog } from '../viewer/page-picker-dialog';

/** «Учебник · с. 12-14» or «Рабочая тетрадь · весь учебник». */
function pagesText(textbook: PickedTextbook): string {
  return [
    TEXTBOOK_KIND_LABELS[textbook.kind],
    textbook.pages === null ? T.planEditor.whole : T.planEditor.pages(textbook.pages),
  ].join(' · ');
}

/** The textbooks of a lesson plan with their pages: the pages change, a textbook goes. */
@Component({
  selector: 'tb-plan-textbooks',
  imports: [ListRow, RouterLink, Button, Tooltip, PagePickerDialog],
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
    }
  `,
})
export class PlanTextbooks {
  protected readonly t = T.planEditor;
  protected readonly icons = TEXTBOOK_KIND_ICONS;
  protected readonly details = pagesText;

  readonly textbooks = input.required<readonly PickedTextbook[]>();
  readonly edit = output<PickedTextbook>();
  readonly pagesPicked = output<PickedTextbook>();
  readonly remove = output<PickedTextbook>();

  protected readonly picking = signal<PickedTextbook | null>(null);
  protected readonly pickerVisible = signal(false);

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
