import { PaneHeader } from '@shared/ui/panes';
import { dayLabel, dayTime } from '@shared/dates/day-label';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Button, ButtonDirective } from 'primeng/button';
import { Message } from 'primeng/message';
import { RouterLink } from '@angular/router';
import { FoldCard } from '@shared/ui/fold-card';
import { Textarea } from 'primeng/textarea';
import { describeError } from '@core/http/error-messages';
import { FileOpener } from '@shared/files/file-opener';
import { FileSaver } from '@shared/files/file-saver';
import { MarkdownView } from '@shared/ui/markdown-view';
import { HomeworkApi } from '../data-access/homework-api';
import { Attachment, BoundTextbook, TaskDetails } from '../data-access/homework.models';
import { AttachmentList } from '../ui/attachment-list';
import { TextbookList, boundTextbookFilename } from '../ui/textbook-list';
import { VideoList } from '@features/textbooks/parts';
import { FilePicker } from '../ui/file-picker';
import { canRecord, VoiceRecorder } from '../ui/voice-recorder';
import { AssistChip } from '@shared/ui/assist-chip';
import { injectMobile } from '@core/layout/mobile';
import { SubmissionList } from '../ui/submission-list';
import { TaskStatusTag } from '../ui/task-status-tag';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { PageHeader } from '@shared/ui/page-header';
import { MyBoardButton } from '@features/boards/parts';
import { HelpButton } from '@features/help/parts';
import { Snackbar } from '@core/snackbar/snackbar';
import { pageDetail } from '@core/routing/page-detail';
import { API_SCOPE } from '@core/http/api-scope';
import {
  readDeviceSetting,
  removeDeviceSetting,
  writeDeviceSetting,
} from '@shared/storage/device-settings';
import { T } from '../i18n/texts';
import { dueIn } from '../homework-labels';
import { QuizSection } from './quiz-section';

/**
 * Student: the detail pane of the homework list-detail (redesign spec §9) — an assignment, the teacher's feedback
 * and handing in an answer, blocks on the pane's surface under labels; «Перейти на доску» when the teacher put
 * the assignment on one of the student's boards. On one pane the header has «back» to the list.
 */
@Component({
  selector: 'tb-my-task-page',
  imports: [
    PaneHeader,
    VideoList,
    ReactiveFormsModule,
    Button,
    Message,
    Textarea,
    MarkdownView,
    AttachmentList,
    TextbookList,
    FilePicker,
    VoiceRecorder,
    AssistChip,
    SubmissionList,
    TaskStatusTag,
    LoadStateView,
    PageHeader,
    HelpButton,
    MyBoardButton,
    QuizSection,
    ButtonDirective,
    RouterLink,
    FoldCard,
    NgTemplateOutlet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (task(); as task) {
      <ng-template tbPaneHeader
        ><tb-page-header
          [title]="task.assignment.title"
          [back]="single() ? list() : null"
          [backLabel]="t.back"
        >
          <tb-help-button help topic="cabinet/homework" />
          @if (task.status !== 'ACCEPTED') {
            <span meta [class.tb-negative]="task.overdue">
              {{
                task.assignment.dueAt
                  ? t.submitUntil(dayTime(task.assignment.dueAt)) +
                    (open(task) ? ' — ' + dueIn(task.assignment.dueAt) : '')
                  : t.noDueDate
              }}
            </span>
          }
          @if (!reviewed(task)) {
            <tb-task-status meta [status]="task.status" />
          }
          @if (!readOnly && task.assignment.boardId) {
            <tb-my-board-button [boardId]="task.assignment.boardId" />
          }</tb-page-header
      ></ng-template>

      <div class="tb-task">
        <div class="tb-task__main">
          @if (task.status === 'ACCEPTED') {
            <div class="tb-task__result">
              <div class="tb-task__grade">
                <span class="tb-task__grade-state">
                  <i class="tb-i tb-i-check_circle" aria-hidden="true"></i>
                  {{ t.resultAccepted }}
                </span>
                @if (task.grade) {
                  <span class="tb-task__grade-value">{{ task.grade }}</span>
                }
                @if (task.reviewedAt) {
                  <span class="tb-task__small">{{ t.reviewed(dayTime(task.reviewedAt)) }}</span>
                }
              </div>
              @if (task.teacherComment) {
                <div class="tb-task__comment">
                  <span class="tb-task__small tb-strong">{{ t.teacherComment }}</span>
                  <p class="tb-pre">{{ task.teacherComment }}</p>
                </div>
              }
            </div>
          } @else if (task.status === 'RETURNED') {
            <div class="tb-task__returned">
              <span class="tb-task__grade-state">
                <i class="tb-i tb-i-replay" aria-hidden="true"></i>
                {{ t.returned }}
              </span>
              @if (task.teacherComment) {
                <p class="tb-pre">{{ task.teacherComment }}</p>
              }
              @if (task.reviewedAt) {
                <span class="tb-task__small">{{ t.reviewed(dayTime(task.reviewedAt)) }}</span>
              }
            </div>
          }

          <ng-template #assignment>
            <tb-markdown [text]="task.assignment.description" />
            @if (task.assignment.videos.length > 0) {
              <h3 class="tb-subtitle">{{ tv.title }}</h3>
              <tb-video-list [videos]="task.assignment.videos" />
            }
          </ng-template>
          <ng-template #materials>
            @if (task.assignment.attachments.length > 0 || task.assignment.textbooks.length > 0) {
              <section>
                <h2 class="tb-task__label">{{ t.materials }}</h2>
                <tb-attachment-list
                  [attachments]="task.assignment.attachments"
                  (download)="download($event)"
                />
                @if (task.assignment.textbooks.length > 0) {
                  <h3 class="tb-subtitle">{{ t.textbooks }}</h3>
                  <tb-textbook-list
                    [textbooks]="task.assignment.textbooks"
                    [downloadable]="true"
                    [mediaLoader]="textbookMedia"
                    (opened)="openTextbook(task.taskId, $event)"
                    (download)="downloadTextbook(task.taskId, $event)"
                  />
                }
              </section>
            }
          </ng-template>

          @if (!reviewed(task)) {
            <section [attr.aria-label]="t.assignment">
              <ng-container [ngTemplateOutlet]="assignment" />
            </section>
          }

          @if (task.status !== 'ASSIGNED') {
            <tb-quiz-section [taskId]="task.taskId" [title]="task.assignment.title" />
          }

          @if (task.status === 'RETURNED' && task.submissions[0]; as last) {
            <section
              class="tb-task__previous"
              [attr.aria-label]="t.attempt(task.submissions.length)"
            >
              <div class="tb-task__answer-head">
                <h2 class="tb-task__answer-title">{{ t.attempt(task.submissions.length) }}</h2>
                <span class="tb-task__muted">{{ t.submitted(dayLabel(last.submittedAt)) }}</span>
              </div>
              @if (last.text) {
                <p class="tb-pre tb-task__muted">{{ last.text }}</p>
              }
              <tb-attachment-list
                [attachments]="last.attachments"
                [audio]="audio"
                (download)="download($event)"
              />
            </section>
          }

          <!-- the family cabinet reads the work, never hands it in (ADR-0069) -->
          @if (task.status !== 'ACCEPTED' && !readOnly) {
            <section
              class="tb-task__answer"
              [class.tb-task__answer--docked]="mobile()"
              [class.tb-bottom-actions]="mobile()"
              [attr.aria-label]="t.myAnswer"
            >
              <div class="tb-task__answer-head">
                <h2 class="tb-task__answer-title">
                  {{
                    task.status === 'RETURNED' ? t.attempt(task.submissions.length + 1) : t.myAnswer
                  }}
                </h2>
                @if (draftSaved()) {
                  <span class="tb-task__muted">{{ t.draftSaved }}</span>
                }
              </div>
              @if (prefilled()) {
                <p class="tb-task__muted">{{ t.prefilled }}</p>
              }
              <textarea
                pTextarea
                id="answer-text"
                [formControl]="text"
                [rows]="mobile() ? 2 : 5"
                [placeholder]="t.answerText"
                [attr.aria-label]="t.answerText"
              ></textarea>
              <tb-file-picker #filePicker [(files)]="files" [button]="false" />
              <tb-file-picker
                #photoPicker
                [(files)]="files"
                [button]="false"
                [list]="false"
                [capture]="true"
              />
              @if (canRecord) {
                <tb-voice-recorder class="tb-task__voice" [(file)]="voice" />
              }
              @if (error(); as message) {
                <p-message severity="error" styleClass="tb-form-message">{{ message }}</p-message>
              }
              <div class="tb-task__actions">
                <tb-assist-chip icon="photo_camera" (click)="photoPicker.choose()">
                  {{ t.photo }}
                </tb-assist-chip>
                <tb-assist-chip icon="attach_file" (click)="filePicker.choose()">
                  {{ t.file }}
                </tb-assist-chip>
                <span class="tb-task__spacer"></span>
                <p-button
                  [label]="task.status === 'RETURNED' ? t.submitAgain : t.submit"
                  icon="tb-i tb-i-send"
                  [loading]="pending()"
                  (onClick)="submit()"
                />
              </div>
            </section>
          }

          <!-- a returned work shows its one attempt above (sketch 27): no fold to repeat it -->
          @if (task.submissions.length > (task.status === 'RETURNED' ? 1 : 0)) {
            <tb-fold-card
              [title]="readOnly ? t.answer : t.myAnswer"
              [summary]="answerSummary(task)"
              [collapsible]="true"
              [single]="true"
            >
              <ng-template>
                <tb-submission-list
                  [submissions]="task.submissions"
                  [audio]="audio"
                  (download)="download($event)"
                />
              </ng-template>
            </tb-fold-card>
          }

          @if (reviewed(task)) {
            <tb-fold-card [title]="t.assignment" [collapsible]="true" [single]="true">
              <ng-template>
                <ng-container [ngTemplateOutlet]="assignment" />
                <ng-container [ngTemplateOutlet]="materials" />
              </ng-template>
            </tb-fold-card>
          }

          @if (task.status === 'ACCEPTED' && next(); as nextId) {
            <div class="tb-task__next" [class.tb-bottom-actions]="mobile()">
              @if (mobile()) {
                <a pButton [text]="true" [routerLink]="list()">{{ t.toList }}</a>
              }
              <a pButton [routerLink]="[list(), nextId]"
                >{{ mobile() ? t.nextShort : t.next }}
                <i class="tb-i tb-i-arrow_forward" aria-hidden="true"></i
              ></a>
            </div>
          }
        </div>

        @if (!reviewed(task)) {
          <aside class="tb-task__side">
            <ng-container [ngTemplateOutlet]="materials" />
            @if (task.status === 'ASSIGNED') {
              <tb-quiz-section [taskId]="task.taskId" [title]="task.assignment.title" />
            }
          </aside>
        }
      </div>
    } @else {
      <ng-template tbPaneHeader
        ><tb-page-header
          [title]="t.assignment"
          [back]="single() ? list() : null"
          [backLabel]="t.back"
      /></ng-template>
      <tb-load-state [state]="state" [what]="t.what" (retry)="load()" />
    }
  `,
  styles: `
    /* a heading over a block on the pane's surface: Title Medium, as «Учебники» (.tb-subtitle) under it */
    .tb-task__label {
      margin: 0 0 var(--tb-space-2);
      color: var(--p-md-on-surface);
      font: var(--tb-type-title-m);
      letter-spacing: var(--tb-tracking-title-m);
    }

    /* the task and the answer, the materials and the test beside; below on a narrow pane */
    .tb-task {
      display: flex;
      flex-wrap: wrap;
      gap: var(--tb-gap-section);
      align-items: flex-start;
    }

    .tb-task__main {
      display: flex;
      flex: 999 1 24rem;
      flex-direction: column;
      gap: var(--tb-space-4);
      min-inline-size: 0;
    }

    /* nothing beside the task (no materials, no test): the task takes the width */
    .tb-task__side:not(:has(section)) {
      display: none;
    }

    .tb-task__side {
      display: flex;
      flex: 1 1 16rem;
      flex-direction: column;
      gap: var(--tb-space-4);
      max-inline-size: 22rem;
    }

    .tb-task__answer {
      display: flex;
      flex-direction: column;
      gap: var(--tb-space-3);
    }

    .tb-task__answer:not(.tb-bottom-actions) {
      padding: var(--tb-space-4);
      border: 1px solid var(--p-md-outline-variant);
      border-radius: var(--tb-shape-lg);
      background: var(--p-md-surface-container-lowest);
    }

    /* a phone: the answer is the bottom action bar (tb-bottom-actions) and stays while the task scrolls */
    .tb-task__answer--docked {
      align-items: stretch;
    }

    /* one pane (sketches 10, 25): one column — the task, the materials and the test, the answer last */
    @media (width < 52.5em) {
      .tb-task {
        flex-direction: column;
        flex-wrap: nowrap;
        align-items: stretch;
        gap: var(--tb-space-4);
      }

      .tb-task__main {
        display: contents;
      }

      .tb-task__side {
        flex: none;
        max-inline-size: none;
      }

      .tb-task__answer {
        order: 1;
      }
    }

    .tb-task__answer-head,
    .tb-task__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--tb-space-2);
      align-items: center;
      justify-content: space-between;
    }

    .tb-task__answer-title {
      margin: 0;
      font: var(--tb-type-title-m);
      letter-spacing: var(--tb-tracking-title-m);
    }

    .tb-task__muted {
      color: var(--p-md-on-surface-variant);
      font: var(--tb-type-label-m);
      letter-spacing: var(--tb-tracking-label-m);
    }

    .tb-task__spacer {
      flex: 1;
    }

    /*
     * the reviewed task (sketches 24, 27, 38): the grade card success-container, the comment
     * primary-container, «Вернули на доработку» error-container; 20 dp corners (ours, as the test card)
     */
    .tb-task__result {
      display: flex;
      flex-wrap: wrap;
      gap: var(--tb-space-4);
    }

    .tb-task__grade,
    .tb-task__comment,
    .tb-task__returned,
    .tb-task__previous {
      display: flex;
      flex-direction: column;
      gap: var(--tb-space-2);
      padding: var(--tb-space-4) var(--tb-space-5);
      border-radius: var(--tb-shape-lg);
    }

    .tb-task__grade {
      flex: 0 0 12.5rem;
      background: var(--p-md-success-container);
      color: var(--p-md-on-success-container);
    }

    /* a phone (sketch 38): the grade card is a row across the width — the grade, then the state and the date */
    @media (width < 37.5em) {
      .tb-task__grade {
        display: grid;
        flex-basis: 100%;
        grid-template-columns: auto 1fr;
        column-gap: var(--tb-space-4);
        align-items: center;
      }

      .tb-task__grade-value {
        grid-row: 1 / 3;
        grid-column: 1;
      }
    }

    .tb-task__comment {
      flex: 1 1 20rem;
      background: var(--p-md-primary-container);
      color: var(--p-md-on-primary-container);
    }

    .tb-task__returned {
      background: var(--p-md-error-container);
      color: var(--p-md-on-error-container);
    }

    .tb-task__previous {
      background: var(--p-md-surface-container-low);
    }

    .tb-task__comment p,
    .tb-task__returned p,
    .tb-task__previous p {
      margin: 0;
      font: var(--tb-type-body-l);
      letter-spacing: var(--tb-tracking-body-l);
    }

    .tb-task__grade-state {
      display: flex;
      align-items: center;
      gap: var(--tb-space-2);
      font: var(--tb-type-title-s);
      letter-spacing: var(--tb-tracking-title-s);
    }

    .tb-task__grade-value {
      font: var(--tb-type-display-s);
      letter-spacing: var(--tb-tracking-display-s);
    }

    .tb-task__small {
      font: var(--tb-type-body-s);
      letter-spacing: var(--tb-tracking-body-s);
    }

    .tb-task__next {
      display: flex;
      gap: var(--tb-space-2);
      justify-content: flex-end;
    }

    .tb-task__next.tb-bottom-actions {
      justify-content: space-between;
    }
  `,
})
export class MyTaskPage {
  protected readonly dayLabel = dayLabel;
  protected readonly dayTime = dayTime;
  protected readonly t = T.myTask;
  protected readonly tv = T.videos;
  private readonly api = inject(HomeworkApi);
  private readonly scope = inject(API_SCOPE);
  /** The family cabinet: the task, the answers and the comments without the answer form. */
  protected readonly readOnly = this.scope.readOnly;
  /** The list of the cabinet's tasks: `/cabinet/homework` or `/family/<id>/homework`. */
  protected readonly list = computed(() => `${this.scope.area()}/homework`);
  protected readonly canRecord = canRecord();
  protected readonly audio = (attachmentId: string) => this.api.myFile(attachmentId);
  private readonly snackbar = inject(Snackbar);
  private readonly fileSaver = inject(FileSaver);
  private readonly fileOpener = inject(FileOpener);

  /** Route parameter. */
  readonly taskId = input.required<string>();
  /** One pane at a time: the header has «back» to the list. */
  readonly single = input(false);
  /** The task «Следующее задание» of an accepted one leads to; `null` — none left. */
  readonly next = input<string | null>(null);
  /** The answer was handed in: the list reads the status again. */
  readonly changed = output<TaskDetails>();

  protected readonly task = signal<TaskDetails | null>(null);

  constructor() {
    pageDetail(() => this.task()?.assignment.title);
    this.text.valueChanges.subscribe((value) => {
      if (this.task() === null) {
        return;
      }
      if (value.trim() === '') {
        removeDeviceSetting(this.draftKey());
      } else {
        writeDeviceSetting(this.draftKey(), value);
      }
      this.draftSaved.set(value.trim() !== '');
    });
    // another work opens beside the list: its own answer form and its own load
    effect(() => {
      this.taskId();
      untracked(() => {
        this.task.set(null);
        this.text.reset();
        this.files.set([]);
        this.error.set(null);
        this.draftSaved.set(false);
        this.prefilled.set(false);
        this.load();
      });
    });
  }
  /** The text of an unsent answer lives on this device, per task (so per student and assignment): see homework.md. */
  private draftKey(): string {
    return `tb.homework.draft.${this.taskId()}`;
  }
  protected readonly draftSaved = signal(false);
  /** The form of a returned work holds the previous answer's text. */
  protected readonly prefilled = signal(false);
  protected readonly mobile = injectMobile();
  readonly text = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(20_000)],
  });
  readonly files = signal<File[]>([]);
  /** The voice record, listened to before sending; it goes with the files. */
  readonly voice = signal<File | null>(null);
  private readonly quiz = viewChild(QuizSection);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly state = new LoadState();

  /** The unsent text of this device; a returned work without one starts from the previous answer. */
  private restoreDraft(task: TaskDetails): void {
    if (this.readOnly) {
      return;
    }
    const draft = task.status === 'ACCEPTED' ? null : readDeviceSetting(this.draftKey());
    const previous = task.status === 'RETURNED' ? task.submissions[0]?.text : null;
    if (draft) {
      this.text.setValue(draft);
      this.draftSaved.set(true);
    } else if (previous) {
      this.text.setValue(previous, { emitEvent: false });
      this.prefilled.set(true);
    }
  }

  /** Checked: the cards say the state, the assignment folds away (sketches 24, 27, 38). */
  protected reviewed(task: TaskDetails): boolean {
    return task.status === 'ACCEPTED' || task.status === 'RETURNED';
  }

  /** Still to hand in: the deadline says how many days are left. */
  protected open(task: TaskDetails): boolean {
    return task.status === 'ASSIGNED' || task.status === 'RETURNED';
  }

  protected readonly dueIn = dueIn;

  protected answerSummary(task: TaskDetails): string {
    const last = task.submissions[0];
    return last ? this.t.answerSummary(!!last.text, last.attachments.length) : '';
  }

  protected load(): void {
    this.api
      .myTask(this.taskId())
      .pipe(this.state.track())
      .subscribe((task) => {
        this.task.set(task);
        this.restoreDraft(task);
      });
  }

  async submit(): Promise<void> {
    const text = this.text.value.trim();
    // a quiz alone is an answer: «Сдать» hands in the open attempt too
    const quiz = this.quiz();
    if (quiz?.started()) {
      await quiz.flush();
    }
    const voice = this.voice();
    const files = voice ? [...this.files(), voice] : this.files();
    if (text === '' && files.length === 0 && !quiz?.started()) {
      this.error.set(T.myTask.empty);
      return;
    }
    if (this.pending()) {
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    this.api.submit(this.taskId(), text === '' ? null : text, files).subscribe({
      next: (task) => {
        this.pending.set(false);
        this.task.set(task);
        removeDeviceSetting(this.draftKey());
        this.draftSaved.set(false);
        this.text.setValue('');
        this.prefilled.set(false);
        this.files.set([]);
        this.voice.set(null);
        this.quiz()?.reload();
        this.changed.emit(task);
        this.snackbar.success(T.myTask.sent);
      },
      error: (error: unknown) => {
        this.pending.set(false);
        this.error.set(describeError(error, T.myTask.failed));
      },
    });
  }

  /** Loads the bound audio/video file for in-portal playback in `TextbookList`. */
  protected readonly textbookMedia = (textbook: BoundTextbook) =>
    this.api.myTextbook(this.taskId(), textbook.textbookId);

  /** The bound pages of a PDF or a picture open in a new tab; a Word file is saved. */
  protected openTextbook(taskId: string, textbook: BoundTextbook): void {
    this.fileOpener.open(
      this.api.myTextbook(taskId, textbook.textbookId),
      textbook.format !== 'DOCUMENT',
      (blob) => boundTextbookFilename(textbook, blob.type),
    );
  }

  protected downloadTextbook(taskId: string, textbook: BoundTextbook): void {
    this.api.myTextbook(taskId, textbook.textbookId).subscribe((blob) => {
      this.fileSaver.save(blob, boundTextbookFilename(textbook, blob.type));
    });
  }

  protected download(file: Attachment): void {
    this.api.myFile(file.id).subscribe((blob) => {
      this.fileSaver.save(blob, file.filename);
    });
  }
}
