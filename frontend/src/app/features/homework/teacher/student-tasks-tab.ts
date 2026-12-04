import { ListRow } from '@shared/ui/list-row';
import { dayLabel } from '@shared/dates/day-label';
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
import { RouterLink } from '@angular/router';
import { Observable, forkJoin, map, of } from 'rxjs';
import { Button } from 'primeng/button';
import { Card } from 'primeng/card';
import { Tag } from 'primeng/tag';
import { EmptyState } from '@shared/ui/empty-state';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { HomeworkApi } from '../data-access/homework-api';
import { MyTask } from '../data-access/homework.models';
import { TASK_STATUS_LABELS, TASK_STATUS_SEVERITIES } from '../homework-labels';
import { T } from '../i18n/texts';

/** Rows shown at first and added by «Показать ещё». */
export const TASKS_PAGE = 20;

/** A member of the group whose tasks the tab lists. */
interface TaskMember {
  readonly id: string;
  readonly displayName: string;
}

/** A task with the name of its student — on a group's card. */
type Row = MyTask & { readonly who: string | null };

/** Works waiting for the teacher first, then by the deadline (none last). */
function byUrgency(a: MyTask, b: MyTask): number {
  const review = Number(b.status === 'SUBMITTED') - Number(a.status === 'SUBMITTED');
  if (review !== 0) {
    return review;
  }
  return (a.dueAt ?? '￿').localeCompare(b.dueAt ?? '￿');
}

/** Open tasks by urgency, then the accepted ones, the latest reviewed first. */
function inOrder(a: MyTask, b: MyTask): number {
  const accepted = Number(a.status === 'ACCEPTED') - Number(b.status === 'ACCEPTED');
  if (accepted !== 0) {
    return accepted;
  }
  return a.status === 'ACCEPTED'
    ? (b.reviewedAt ?? b.assignedAt).localeCompare(a.reviewedAt ?? a.assignedAt)
    : byUrgency(a, b);
}

/**
 * The Задания tab of a student's card (redesign spec §8): every task of the student with its status — the
 * open ones first (works to review first), then the accepted ones with the grade — each a link to the task. On a group's
 * card (`members`) the tasks of every member, each with the member's name.
 */
@Component({
  selector: 'tb-student-tasks-tab',
  imports: [ListRow, Button, Card, EmptyState, LoadStateView, RouterLink, Tag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-card [header]="t.title">
      <tb-load-state [state]="state" [what]="t.what" [skeleton]="true" (retry)="load()">
        @if (tasks().length === 0) {
          <tb-empty-state [compact]="true" icon="tb-i-assignment" [title]="t.nothing" />
        } @else {
          <ul class="tb-list tb-list--no-phone-lead" [attr.aria-label]="t.title">
            @for (task of visible(); track task.taskId + (task.who ?? '')) {
              <li tbListRow>
                <span
                  class="tb-list__lead"
                  [class.tb-list__lead--error]="task.overdue"
                  [class.tb-list__lead--warning]="!task.overdue && task.status === 'SUBMITTED'"
                  aria-hidden="true"
                  ><i class="tb-i tb-i-assignment"></i
                ></span>
                <div class="tb-list__text">
                  <a
                    class="tb-list__title tb-link"
                    [routerLink]="['/teacher/homework/tasks', task.taskId]"
                    >{{ task.title }}</a
                  >
                  <span class="tb-list__supporting">
                    @if (task.who !== null) {
                      {{ task.who }} ·
                    }
                    @if (task.status === 'ACCEPTED') {
                      @if (task.reviewedAt !== null) {
                        {{ t.reviewed(dayLabel(task.reviewedAt)) }}
                      }
                      @if (task.grade !== null) {
                        · {{ grade(task.grade) }}
                      }
                    } @else {
                      @if (task.dueAt !== null) {
                        {{ t.until(dayLabel(task.dueAt)) }}
                      } @else {
                        {{ noDueDate }}
                      }
                    }
                  </span>
                </div>
                <div class="tb-list__trail">
                  @if (task.overdue) {
                    <p-tag [value]="overdue" severity="danger" />
                  } @else {
                    <p-tag
                      [value]="statusLabels[task.status]"
                      [severity]="statusSeverities[task.status]"
                    />
                  }
                </div>
              </li>
            }
          </ul>
          @if (visible().length < tasks().length) {
            <p-button [label]="t.showMore" [text]="true" (onClick)="showMore()" />
          }
        }
      </tb-load-state>
    </p-card>
  `,
})
export class StudentTasksTab {
  protected readonly dayLabel = dayLabel;
  protected readonly t = T.tasksTab;
  protected readonly overdue = T.overdue;
  protected readonly noDueDate = T.noDueDate;
  protected readonly grade = T.grade;
  protected readonly statusLabels = TASK_STATUS_LABELS;
  protected readonly statusSeverities = TASK_STATUS_SEVERITIES;
  private readonly api = inject(HomeworkApi);

  /** The student whose tasks the tab lists; or else `members`. */
  readonly studentId = input<string | null>(null);
  /** The members of a group: the tasks of each of them. */
  readonly members = input<readonly TaskMember[] | null>(null);

  protected readonly state = new LoadState();
  protected readonly tasks = signal<readonly Row[]>([]);
  private readonly shown = signal(TASKS_PAGE);
  protected readonly visible = computed(() => this.tasks().slice(0, this.shown()));

  constructor() {
    effect(() => {
      this.studentId();
      this.members();
      untracked(() => {
        this.load();
      });
    });
  }

  protected load(): void {
    this.shown.set(TASKS_PAGE);
    this.read()
      .pipe(this.state.track())
      .subscribe((tasks) => {
        this.tasks.set([...tasks].sort(inOrder));
      });
  }

  private read(): Observable<Row[]> {
    const members = this.members();
    if (members === null) {
      return this.api
        .studentTasks(this.studentId() ?? '')
        .pipe(map((tasks) => tasks.map((task) => ({ ...task, who: null }))));
    }
    if (members.length === 0) {
      return of([]);
    }
    return forkJoin(
      members.map((member) =>
        this.api
          .studentTasks(member.id)
          .pipe(map((tasks) => tasks.map((task) => ({ ...task, who: member.displayName })))),
      ),
    ).pipe(map((lists) => lists.flat()));
  }

  protected showMore(): void {
    this.shown.update((shown) => shown + TASKS_PAGE);
  }
}
