import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { API_SCOPE } from '@core/http/api-scope';
import { MyBoardLinks } from '@features/boards/parts';
import { TeacherWaiting } from '@features/meetings/parts';
import { LessonActions } from '../ui/lesson-actions';
import { ScheduleApi } from '../data-access/schedule-api';
import {
  ChangeKind,
  MyScheduleSummary,
  ScheduleSettings,
  ScheduledLesson,
} from '../data-access/schedule.models';
import { formatClockTime, lessonWith, requestKindLabel } from '../schedule-labels';
import { LessonTimeTile } from '../ui/lesson-time-tile';
import { injectLessonClock } from './lesson-clock';
import { ChangeRequestDialog } from '../student/change-request-dialog';
import { Snackbar } from '@core/snackbar/snackbar';
import { EmptyState } from '@shared/ui/empty-state';
import { WavyProgress } from '@shared/ui/wavy-progress';
import { T } from '../i18n/texts';

/**
 * Student's home: the nearest lesson in the teacher's hero (`tb-hero`) — the time tile, the group (or
 * «Занятие») with the topic, «до 19:00», a sent request and the lessons of the week; while it runs,
 * the wavy bar of the elapsed time; then the action row: the boards as chips and the teacher's
 * presence at the start, the requests to move or cancel (not while it runs) and the lesson link at
 * the end. The title «Ближайшее занятие» is for screen readers only.
 */
@Component({
  selector: 'tb-next-lesson-widget',
  imports: [
    EmptyState,
    ChangeRequestDialog,
    LessonActions,
    LessonTimeTile,
    MyBoardLinks,
    TeacherWaiting,
    WavyProgress,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- the lesson hero of the home pages (styles/_home.scss), as the teacher's (488.7) -->
    @if (summary().next; as lesson) {
      <section class="tb-hero">
        <h2 class="tb-sr-only">{{ t.title }}</h2>
        @if (time(); as time) {
          <tb-lesson-time-tile class="tb-hero__tile" [time]="time" />
        }
        <div class="tb-hero__who">
          <strong class="tb-hero__name">{{
            lesson.title ?? (lesson.groupId !== null ? with(lesson) : t.lesson)
          }}</strong>
          @if (lesson.topic !== null) {
            <span>{{ lesson.topic }}</span>
          }
          <span class="tb-hero__line">{{ t.until(clockTime(lesson.endsAt)) }}</span>
          @if (lesson.pendingRequests[0]; as request) {
            <span class="tb-hero__line">{{ t.requestSent(kind(request)) }}</span>
          }
          <span class="tb-hero__line">{{ t.week(summary().weekLessons) }}</span>
        </div>
        @if (time(); as time) {
          @if (time.phase === 'live') {
            <tb-wavy-progress
              class="tb-hero__progress"
              [value]="(time.elapsed / lesson.durationMinutes) * 100"
              [label]="t.elapsed(time.elapsed, lesson.durationMinutes)"
            />
          }
        }
        <div class="tb-hero__actions">
          @if (!readOnly) {
            <tb-my-board-links [groupName]="lesson.groupId === null ? null : lesson.groupName" />
            @if (time()?.phase === 'live' && lesson.joinUrl?.includes('/call/')) {
              <tb-teacher-waiting [groupId]="lesson.groupId" />
            }
          }
          <!-- the family cabinet does not join the lesson, but asks to move it (ADR-0069, 454.3) -->
          <tb-lesson-actions
            class="tb-hero__end"
            [joinUrl]="readOnly ? null : lesson.joinUrl"
            [requests]="lesson.pendingRequests.length === 0 && time()?.phase !== 'live'"
            [group]="lesson.groupId !== null"
            [hero]="true"
            rescheduleIcon="tb-i tb-i-calendar_month"
            (ask)="ask(lesson, $event)"
          />
        </div>
      </section>
    } @else {
      <section class="tb-hero tb-hero--empty">
        <h2 class="tb-sr-only">{{ t.title }}</h2>
        <tb-empty-state [compact]="true" icon="tb-i-calendar_month" [title]="t.nothing" />
        <div class="tb-widget-footer">
          <span class="tb-muted">{{ t.week(summary().weekLessons) }}</span>
        </div>
      </section>
    }

    <tb-change-request-dialog
      [(visible)]="requestVisible"
      [lesson]="summary().next"
      [kind]="requestKind()"
      [lateCancellationMinutes]="settings()?.lateCancellationMinutes ?? 0"
      (sent)="onSent()"
    />
  `,
  styles: `
    /* the hero's phone-wide rule (styles/_home.scss) measures this */
    :host {
      display: block;
      container-type: inline-size;
    }
  `,
})
export class NextLessonWidget implements OnInit {
  protected readonly t = T.next;
  private readonly snackbar = inject(Snackbar);
  private readonly api = inject(ScheduleApi);
  /** The family cabinet: the lesson without its link and boards; the parent may ask to move it. */
  protected readonly readOnly = inject(API_SCOPE).readOnly;

  readonly summary = input.required<MyScheduleSummary>();
  /** A request was sent, or the lesson is over: the home page reloads the summary. */
  readonly changed = output();

  protected readonly kind = requestKindLabel;
  protected readonly with = lessonWith;
  protected readonly clockTime = formatClockTime;
  protected readonly settings = signal<ScheduleSettings | null>(null);
  protected readonly requestVisible = signal(false);
  protected readonly requestKind = signal<ChangeKind>('RESCHEDULE');
  protected readonly time = injectLessonClock(
    computed(() => this.summary().next),
    () => {
      this.changed.emit();
    },
  );

  protected onSent(): void {
    this.snackbar.success(T.next.sent);
    this.changed.emit();
  }

  ngOnInit(): void {
    this.api.settings().subscribe((settings) => {
      this.settings.set(settings);
    });
  }

  ask(lesson: ScheduledLesson, kind: ChangeKind): void {
    if (lesson.pendingRequests.length === 0) {
      this.requestKind.set(kind);
      this.requestVisible.set(true);
    }
  }
}
