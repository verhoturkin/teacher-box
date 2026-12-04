import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { map } from 'rxjs';
import { SelectButton } from 'primeng/selectbutton';
import { Textarea } from 'primeng/textarea';
import { describeError } from '@core/http/error-messages';
import { Snackbar } from '@core/snackbar/snackbar';
import { EditorAutosave } from '@shared/forms/editor-autosave';
import { ScheduleApi } from '../data-access/schedule-api';
import { ScheduledLesson } from '../data-access/schedule.models';
import { T } from '../i18n/texts';

/**
 * The summary of a held lesson inside its card, one card like «Итог» and «ДЗ» (469.3): «Что прошли»,
 * written by the teacher; the students of the lesson read it in their history. The text saves itself a
 * moment after the teacher stops typing and when the card closes; nothing is sent.
 *
 * With a plan on the lesson (466.3) the row has «По плану | Не всё по плану»: «По плану» shows no
 * field and clears the deviations, «Не всё по плану» (picked while deviations are saved) opens the
 * field for them.
 */
@Component({
  selector: 'tb-lesson-summary',
  imports: [FormsModule, SelectButton, Textarea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- one card like «Итог» and «ДЗ»: the row «Что прошли» (with a plan, «По плану | Не всё по плану» at
         its end) and the field inside it; the text saves itself -->
    <ul class="tb-list tb-list--no-phone-lead tb-lesson-summary" [attr.aria-label]="t.title">
      <li>
        <span class="tb-list__lead" aria-hidden="true"><i class="tb-i tb-i-summarize"></i></span>
        <div class="tb-list__text">
          <span class="tb-list__title">{{ t.covered }}</span>
          @if (savedAt(); as at) {
            <span class="tb-list__supporting" role="status">{{ t.savedAt(at) }}</span>
          }
        </div>
        @if (byPlan()) {
          <div class="tb-list__trail">
            <!-- M3 connected button group, single-select: it changes what the card shows -->
            <p-selectbutton
              [options]="modes"
              optionLabel="label"
              optionValue="value"
              [allowEmpty]="false"
              [ngModel]="offPlanOpen() ? 'OFF_PLAN' : 'BY_PLAN'"
              (ngModelChange)="pickMode($event)"
              [ariaLabel]="t.covered"
            >
            </p-selectbutton>
          </div>
        }
      </li>
      @if (!byPlan() || offPlanOpen()) {
        <li class="tb-lesson-summary__body">
          <div class="tb-field">
            <label for="lesson-summary-text">{{ byPlan() ? t.offPlan : t.text }}</label>
            <textarea
              pTextarea
              id="lesson-summary-text"
              aria-describedby="lesson-summary-hint"
              rows="4"
              maxlength="4000"
              [placeholder]="byPlan() ? t.offPlanPlaceholder : t.coveredPlaceholder"
              [ngModel]="summary()"
              (ngModelChange)="type($event)"
            ></textarea>
            <small class="tb-hint" id="lesson-summary-hint">{{
              byPlan() ? t.offPlanHint : t.coveredHint
            }}</small>
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    textarea {
      box-sizing: border-box;
      width: 100%;
      resize: vertical;
    }

    /* ours: the field row takes the whole width of the card under the row «Что прошли» */
    .tb-list > li.tb-lesson-summary__body {
      grid-template-areas: none;
      grid-template-columns: minmax(0, 1fr);
      row-gap: var(--tb-space-2);
    }

    /* the toggle row keeps its own columns, as «Итог» does in the lesson card */
    @container (width > 26rem) {
      .tb-list > li:has(> .tb-list__trail p-selectbutton) {
        grid-template-columns: 2.5rem minmax(0, 1fr) auto;
        column-gap: var(--tb-space-4);
      }
    }

    @media (width < 37.5em) {
      @container (width > 26rem) {
        .tb-list > li:has(> .tb-list__trail p-selectbutton) {
          grid-template-columns: minmax(0, 1fr) auto;
        }
      }
    }

    /* a narrow card: the toggle goes under the text */
    @container (max-width: 26rem) {
      .tb-list > li:has(> .tb-list__trail p-selectbutton) {
        grid-template-areas: 'text text' 'trail trail';
      }
    }
  `,
})
export class LessonSummarySection {
  protected readonly t = T.lessonSummary;
  private readonly api = inject(ScheduleApi);
  private readonly snackbar = inject(Snackbar);

  readonly lesson = input.required<ScheduledLesson>();
  /** The lesson as the last write returned it. */
  readonly saved = output<ScheduledLesson>();

  // a string, so a lesson given again with the same text keeps what the teacher is typing
  private readonly savedSummary = computed(() => this.lesson().summary ?? '');
  /** With a plan the summary holds only the deviations from it (466.3). */
  protected readonly byPlan = computed(() => this.lesson().planId !== null);
  /** «Не всё по плану» was picked, or deviations are saved. */
  protected readonly offPlanOpen = linkedSignal(() => this.savedSummary() !== '');
  protected readonly summary = linkedSignal(() => this.savedSummary());
  private destroyed = false;
  /** «Что прошли» saves itself a moment after the teacher stops typing, and at once when the card closes. */
  private readonly autosave = new EditorAutosave<ScheduledLesson>({
    canSave: () => this.summary().trim() !== this.savedSummary(),
    snapshot: () => this.summary().trim(),
    write: () =>
      this.api
        .updateSummary(this.lesson().id, this.blankToNull(this.summary()))
        .pipe(map((lesson) => ({ assignment: lesson, complete: true }))),
    saved: ({ assignment }) => {
      if (!this.destroyed) {
        this.saved.emit(assignment);
      }
    },
    failed: (failure) => {
      this.snackbar.error(describeError(failure, this.t.failed));
    },
  });
  protected readonly savedAt = this.autosave.savedAt;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.autosave.run();
    });
  }

  /** The teacher typed: the text saves itself after a pause. */
  protected type(text: string): void {
    this.summary.set(text);
    this.autosave.schedule();
  }

  protected readonly modes = [
    { value: 'BY_PLAN', label: this.t.byPlan },
    { value: 'OFF_PLAN', label: this.t.offPlanOpen },
  ];

  /** «По плану» takes the deviations off at once; «Не всё по плану» opens the field. */
  protected pickMode(mode: 'BY_PLAN' | 'OFF_PLAN'): void {
    this.offPlanOpen.set(mode === 'OFF_PLAN');
    if (mode === 'BY_PLAN') {
      this.summary.set('');
      this.autosave.run();
    }
  }

  private blankToNull(text: string): string | null {
    const trimmed = text.trim();
    return trimmed === '' ? null : trimmed;
  }
}
