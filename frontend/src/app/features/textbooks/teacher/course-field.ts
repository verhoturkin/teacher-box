import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Select } from 'primeng/select';
import { Course } from '../data-access/courses.models';
import { courseOptions } from '../course-options';
import { T } from '../i18n/texts';

/**
 * «Курс» in the profile form of a student's or a group's card (ADR-0071, 488.11): a select of the one
 * current course («Без курса» first), written with the rest of the form by its «Сохранить». A former student
 * or an archived group keeps the course but takes no new one: the form disables the control.
 */
@Component({
  selector: 'tb-course-field',
  imports: [ReactiveFormsModule, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tb-field">
      <label [for]="inputId()">{{ t.label }}</label>
      <p-select
        [inputId]="inputId()"
        [formControl]="control()"
        [options]="options()"
        optionLabel="label"
        optionValue="value"
        appendTo="body"
        [fluid]="true"
      />
      <small class="tb-hint">{{ kind() === 'STUDENT' ? t.studentHint : t.groupHint }}</small>
    </div>
  `,
})
export class CourseField {
  protected readonly t = T.current;

  readonly inputId = input.required<string>();
  readonly kind = input.required<'STUDENT' | 'GROUP'>();
  readonly control = input.required<FormControl<string | null>>();
  /** The teacher's courses in their order. */
  readonly courses = input<readonly Course[]>([]);

  protected readonly options = computed(() => courseOptions(this.courses()));
}
