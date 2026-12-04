import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { API_SCOPE } from '@core/http/api-scope';
import { Button } from 'primeng/button';
import { JoinLessonButton } from '@features/meetings/parts';
import { ChangeKind } from '../data-access/schedule.models';
import { T } from '../i18n/texts';

/**
 * The student's buttons of a lesson: «Войти в урок» when the lesson has a meeting, «Перенести» and
 * «Отменить» («Не приду» in a group). In a row (a computer) they are items of the row they stand
 * in. Stacked (a phone: the bottom sheet of a lesson, the nearest lesson on the home page) the
 * meeting takes the whole width and the requests are a standard button group of two halves under
 * it (`tb-button-group--fill`, ADR-0022).
 */
@Component({
  selector: 'tb-lesson-actions',
  imports: [Button, JoinLessonButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.tb-lesson-actions--stacked]': 'stacked()',
    '[class.tb-lesson-actions--hero]': 'hero() && !stacked()',
    '[style.display]': "stacked() || hero() ? 'flex' : 'contents'",
  },
  template: `
    @if (joinUrl(); as url) {
      <tb-join-lesson-button
        [url]="url"
        [label]="joinLabel()"
        [tonal]="inRow()"
        [medium]="hero()"
      />
    }
    @if (requests()) {
      <div
        class="tb-button-group"
        [class.tb-button-group--fill]="stacked()"
        role="group"
        [attr.aria-label]="t.requests"
      >
        <p-button
          [label]="t.reschedule"
          [icon]="rescheduleIcon()"
          severity="secondary"
          (onClick)="ask.emit('RESCHEDULE')"
        />
        <p-button
          [class.tb-button-steady]="!stacked()"
          [label]="cancelLabel()"
          severity="secondary"
          (onClick)="ask.emit('CANCEL')"
        />
      </div>
    }
  `,
})
export class LessonActions {
  protected readonly t = T.actions;
  /** The link of the lesson's meeting; none: no «Войти в урок». */
  readonly joinUrl = input<string | null>(null);
  readonly joinLabel = input(T.actions.join);
  /** Whether the student may ask to move or cancel the lesson. */
  readonly requests = input(true);
  /** A group lesson is not cancelled by a student: they will not come. */
  readonly group = input(false);
  /** One under another across the width (a phone), not in a row. */
  readonly stacked = input(false);
  /**
   * The buttons stand in a row of a list: «Войти в урок» is tonal and «Перенести» text, there is one
   * filled button only in the hero of the home page and in the bottom sheet (ADR-0026).
   */
  readonly inRow = input(false);
  /**
   * The nearest lesson on the home page: «Войти в урок» is the medium button (ADR-0045); not stacked,
   * the buttons are one group of the hero's action row with the meeting last (M3: the trailing edge).
   */
  readonly hero = input(false);
  readonly rescheduleIcon = input<string | undefined>(undefined);
  readonly ask = output<ChangeKind>();

  /** The family cabinet: the parent says the child will not come. */
  private readonly family = inject(API_SCOPE).readOnly;
  protected readonly cancelLabel = computed(() => {
    if (!this.group()) {
      return T.actions.cancel;
    }
    return this.family ? T.actions.childWontCome : T.actions.wontCome;
  });
}
