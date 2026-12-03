import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { dayTime } from '@shared/dates/day-label';
import { Observable } from 'rxjs';
import { Attachment, Submission } from '../data-access/homework.models';
import { AttachmentList } from './attachment-list';
import { EmptyState } from '@shared/ui/empty-state';
import { T } from '../i18n/texts';

/** All attempts of a student, newest first. The answer text is shown as plain text. */
@Component({
  selector: 'tb-submission-list',
  imports: [EmptyState, AttachmentList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (submission of submissions(); track submission.id; let first = $first) {
      <article class="tb-submission" [class.tb-submission--old]="!first">
        <header class="tb-muted">
          {{ first ? t.lastAnswer : t.previousAnswer }} ·
          {{ dayTime(submission.submittedAt) }}
        </header>
        @if (submission.text) {
          <p class="tb-pre">{{ submission.text }}</p>
        }
        <tb-attachment-list
          [attachments]="submission.attachments"
          [audio]="audio()"
          (download)="download.emit($event)"
        />
      </article>
    } @empty {
      <tb-empty-state icon="tb-i-forum" [title]="t.noAnswers" />
    }
  `,
})
export class SubmissionList {
  protected readonly dayTime = dayTime;
  protected readonly t = T.ui;
  readonly submissions = input.required<readonly Submission[]>();
  readonly download = output<Attachment>();
  /** The player's file loader, passed to the files of every attempt. */
  readonly audio = input<((attachmentId: string) => Observable<Blob>) | null>(null);
}
