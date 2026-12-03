import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

/**
 * §10 One place for row buttons (`$row-buttons`, `styles/_lists.scss`): on the right of a wide list, under the
 * text from the title on in a narrow one (< 26 rem: a phone, the queue of Today). `p-button` and `a[pButton]`
 * follow the same rule.
 */
@Component({
  selector: 'tb-gallery-row-actions',
  imports: [RouterLink, ButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (width of widths; track width) {
      <ul
        [class]="'tb-list tb-gallery-row-actions--' + width"
        [attr.aria-label]="'Row actions, ' + width"
      >
        <li>
          <span class="tb-list__lead" aria-hidden="true"><i class="tb-i tb-i-fact_check"></i></span>
          <div class="tb-list__text">
            <span class="tb-list__title">Mark the lesson</span>
            <span class="tb-list__supporting">Anna Petrova · Tue 14:00</span>
          </div>
          <div class="tb-list__trail">
            <p-button label="Held" severity="secondary" />
            <p-button label="Missed" severity="secondary" [text]="true" />
          </div>
        </li>
        <li>
          <span class="tb-list__lead tb-list__lead--warning" aria-hidden="true"
            ><i class="tb-i tb-i-rate_review"></i
          ></span>
          <div class="tb-list__text">
            <span class="tb-list__title">Review the work</span>
            <span class="tb-list__supporting">Ivan Orlov · Essay</span>
          </div>
          <div class="tb-list__trail">
            <a pButton severity="secondary" [routerLink]="[]">Review</a>
          </div>
        </li>
      </ul>
    }
    <code class="tb-gallery-name"
      >.tb-list__trail buttons: right; list &lt; 26rem — under .tb-list__text</code
    >
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--tb-space-4);
    }

    /* a narrow card, as the queue column of Today */
    .tb-gallery-row-actions--narrow {
      max-inline-size: 22rem;
    }
  `,
})
export class RowActionsSample {
  protected readonly widths = ['wide', 'narrow'] as const;
}
