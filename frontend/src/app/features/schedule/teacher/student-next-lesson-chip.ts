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
import { locale } from '@core/i18n/language';
import { toIsoDate } from '@shared/dates/iso-date';
import { AssistChip } from '@shared/ui/assist-chip';
import { LessonsOf, ScheduleApi } from '../data-access/schedule-api';
import { ScheduledLesson } from '../data-access/schedule.models';
import { dayCaption } from '../home/lesson-clock';
import { T } from '../i18n/texts';

/** How far ahead the chip looks. */
const DAYS = 60;
const DAY_MS = 86_400_000;
const TIME = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' });

/**
 * The header of a student's or a group's card (488.10): the next planned lesson as an M3 assist chip
 * («Занятие: Завтра, 15:00»), nothing when none is planned or the read fails. The click is the host's
 * (it opens Занятия).
 */
@Component({
  selector: 'tb-student-next-lesson-chip',
  imports: [AssistChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (label(); as text) {
      <tb-assist-chip icon="event">{{ text }}</tb-assist-chip>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class StudentNextLessonChip {
  private readonly api = inject(ScheduleApi);

  /** Whose lessons: a student's (with their group lessons) or a group's. */
  readonly of = input.required<LessonsOf>();
  /** Changed by the card when it planned a lesson: the lessons are read again. */
  readonly revision = input(0);

  private readonly lessons = signal<readonly ScheduledLesson[]>([]);
  protected readonly label = computed(() => {
    const now = Date.now();
    const next = this.lessons()
      .filter((lesson) => lesson.status === 'SCHEDULED' && new Date(lesson.endsAt).getTime() > now)
      .reduce<ScheduledLesson | null>(
        (first, lesson) => (first === null || lesson.startsAt < first.startsAt ? lesson : first),
        null,
      );
    if (next === null) {
      return null;
    }
    const start = new Date(next.startsAt);
    return T.nextLessonChip.label(`${dayCaption(start, new Date(now))}, ${TIME.format(start)}`);
  });

  constructor() {
    effect(() => {
      this.revision();
      const whose = this.of();
      untracked(() => {
        const today = new Date();
        this.api
          .lessons(toIsoDate(today), toIsoDate(new Date(today.getTime() + DAYS * DAY_MS)), whose)
          .pipe(catchError(() => of([])))
          .subscribe((lessons) => {
            this.lessons.set(lessons);
          });
      });
    });
  }
}
