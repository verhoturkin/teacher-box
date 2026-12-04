import { dayLabel, dayTime } from '@shared/dates/day-label';
import { TaskSummary } from '@features/homework/data-access/homework.models';
import { T } from '@features/homework/i18n/texts';

/** The status lines of the students of an assignment, in the teacher's locale. */
export class TaskLines {
  private readonly t = T.page;

  /** «Сдано сегодня, 09:12», «Принято вчера · оценка 4», «Отправлено на доработку пн, 28 окт.», «Просрочено на 3 дня». */
  status(task: TaskSummary, dueAt: string | null): string {
    if (task.status === 'ACCEPTED' && task.reviewedAt !== null) {
      const when = dayLabel(task.reviewedAt);
      return task.grade === null ? this.t.acceptedOn(when) : this.t.acceptedGrade(when, task.grade);
    }
    if (task.status === 'RETURNED' && task.reviewedAt !== null) {
      return this.t.returnedOn(dayLabel(task.reviewedAt));
    }
    if (task.submittedAt === null) {
      return task.overdue && dueAt !== null
        ? this.t.overdueBy(Math.max(1, daysAgo(dueAt)))
        : this.t.notSubmitted;
    }
    return this.t.submittedAt(dayTime(task.submittedAt));
  }

  /** A compact row's one line: the status line and the quiz score. */
  row(task: TaskSummary, dueAt: string | null): string {
    const line = this.status(task, dueAt);
    return task.quizScore !== null && task.quizMax !== null
      ? `${line} · ${this.t.quiz(task.quizScore, task.quizMax)}`
      : line;
  }
}

/** Whole days from the day of `value` to today (0: today, 1: yesterday). */
function daysAgo(value: string): number {
  const day = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day(new Date()) - day(new Date(value))) / 86_400_000);
}
