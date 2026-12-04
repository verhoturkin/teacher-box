import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { catchError, of } from 'rxjs';
import { AssistChip } from '@shared/ui/assist-chip';
import { HomeworkApi } from '../data-access/homework-api';
import { MyTask } from '../data-access/homework.models';
import { T } from '../i18n/texts';

/**
 * The header of a student's card (488.10): the works waiting for the teacher's review as an M3 assist chip
 * («2 задания на проверке»), nothing when there are none or the read fails. The click is the host's (it
 * opens Задания).
 */
@Component({
  selector: 'tb-student-review-chip',
  imports: [AssistChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (count() > 0) {
      <tb-assist-chip icon="assignment">{{ t.count(count()) }}</tb-assist-chip>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class StudentReviewChip {
  protected readonly t = T.reviewChip;
  private readonly api = inject(HomeworkApi);

  readonly studentId = input.required<string>();

  private readonly tasks = signal<readonly MyTask[]>([]);
  protected readonly count = computed(
    () => this.tasks().filter((task) => task.status === 'SUBMITTED').length,
  );

  constructor() {
    effect(() => {
      const studentId = this.studentId();
      untracked(() => {
        this.api
          .studentTasks(studentId)
          .pipe(catchError(() => of([])))
          .subscribe((tasks) => {
            this.tasks.set(tasks);
          });
      });
    });
  }
}
