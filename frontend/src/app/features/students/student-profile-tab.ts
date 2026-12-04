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
} from '@angular/core';
import { dayTime } from '@shared/dates/day-label';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Observable, concat, tap } from 'rxjs';
import { Button } from 'primeng/button';
import { Card } from 'primeng/card';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { Textarea } from 'primeng/textarea';
import { StudentPriceCard } from '@features/billing/parts';
import { RoomOwnerRef, RoomPanel } from '@features/meetings/parts';
import { StudentChannels } from '@features/notifications/parts';
import { Course, CourseField, CoursesApi } from '@features/textbooks/parts';
import { describeError } from '@core/http/error-messages';
import { guardUnsaved } from '@core/routing/unsaved-changes';
import { LabelColor } from '@core/theme/label-colors';
import { SHARED_T } from '@shared/i18n/texts';
import { FieldErrors, revealErrors } from '@shared/ui/field-errors';
import {
  IdentityApi,
  LabelColorField,
  Student,
  StudentProfileInput,
} from '@features/identity/parts';
import { T } from './i18n/texts';
import { StudentGuardiansCard } from './student-guardians-card';
import { StudentTagsFields, sameTags, savedTags } from './student-tags-fields';

/** The profile of a student as the form holds it: empty strings for missing values. */
interface ProfileValue {
  readonly displayName: string;
  readonly email: string;
  readonly phone: string;
  readonly note: string;
  readonly defaultTopic: string;
  readonly color: LabelColor | null;
  readonly courseId: string | null;
}

const PROFILE_KEYS = ['displayName', 'email', 'phone', 'note', 'defaultTopic', 'color'] as const;

function valueOf(student: Student, courseId: string | null): ProfileValue {
  return {
    displayName: student.displayName,
    email: student.email ?? '',
    phone: student.phone ?? '',
    note: student.note ?? '',
    defaultTopic: student.defaultTopic ?? '',
    color: student.color,
    courseId,
  };
}

function inputOf(value: ProfileValue): StudentProfileInput {
  const optional = (text: string): string | null => (text.trim() === '' ? null : text.trim());
  return {
    displayName: value.displayName.trim(),
    email: optional(value.email),
    phone: optional(value.phone),
    note: value.note.trim() === '' ? null : value.note,
    defaultTopic: optional(value.defaultTopic),
    color: value.color,
  };
}

/**
 * The Профиль tab of a student's card (redesign spec §8, 488.11): one form — «Данные ученика» (the name, the
 * contacts, the note), «Занятия» (the default topic, the colour, the course of ADR-0071) and the tags
 * (ADR-0055) — with one save row «Отмена» · «Сохранить» stuck to the bottom while the form differs from the
 * saved student. «Сохранить» writes the profile, the tags and the course in turn, each only if changed; a
 * failed write keeps the form with the error, and the writes done before it count as saved, so a retry
 * repeats only the rest. Leaving with changes asks «Отменить изменения?» (`guardUnsaved`). Under the form,
 * what applies at once: the lesson price (until 488.12), «Связь» (the messengers and the video meeting),
 * «Родители» (ADR-0069) and «Вход в кабинет» (the login the student chose, the invitation link).
 */
@Component({
  selector: 'tb-student-profile-tab',
  imports: [
    ReactiveFormsModule,
    Button,
    Card,
    InputText,
    Message,
    Textarea,
    FieldErrors,
    LabelColorField,
    RoomPanel,
    StudentChannels,
    StudentPriceCard,
    StudentGuardiansCard,
    StudentTagsFields,
    CourseField,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let row = student();
    <form tbFieldErrors class="tb-profile-form" [formGroup]="form" (ngSubmit)="save()">
      <div class="tb-settings-grid">
        <p-card [header]="t.details">
          <div class="tb-form">
            <div class="tb-field tb-field--required">
              <label for="profile-name">{{ f.name }}</label>
              <input
                pInputText
                id="profile-name"
                formControlName="displayName"
                autocomplete="off"
                placeholder=" "
                aria-required="true"
              />
            </div>
            <div class="tb-field">
              <label for="profile-email">{{ f.email }}</label>
              <input
                pInputText
                id="profile-email"
                type="email"
                formControlName="email"
                autocomplete="off"
                placeholder=" "
              />
            </div>
            <div class="tb-field">
              <label for="profile-phone">{{ f.phone }}</label>
              <input
                pInputText
                id="profile-phone"
                formControlName="phone"
                autocomplete="off"
                placeholder=" "
              />
            </div>
            <div class="tb-field">
              <label for="profile-note">{{ f.note }}</label>
              <textarea
                pTextarea
                id="profile-note"
                formControlName="note"
                rows="3"
                placeholder=" "
              ></textarea>
            </div>
          </div>
        </p-card>

        <p-card [header]="t.lessons">
          <div class="tb-form">
            <div class="tb-field">
              <label for="profile-topic">{{ f.defaultTopic }}</label>
              <input
                pInputText
                id="profile-topic"
                formControlName="defaultTopic"
                autocomplete="off"
                placeholder=" "
                aria-describedby="profile-topic-hint"
              />
              <small id="profile-topic-hint" class="tb-hint">{{ f.defaultTopicHint }}</small>
            </div>
            <tb-label-color-field inputId="profile-color" [control]="form.controls.color" />
            <tb-course-field
              kind="STUDENT"
              [inputId]="'course-' + row.id"
              [control]="form.controls.courseId"
              [courses]="courses()"
            />
          </div>
        </p-card>
      </div>

      <tb-student-tags-fields [(values)]="tags" />

      @if (changed()) {
        <div class="tb-save-row tb-bottom-actions" role="status">
          @if (error(); as message) {
            <p-message severity="error" styleClass="tb-form-message tb-profile-form__error">{{
              message
            }}</p-message>
          } @else {
            <span class="tb-save-row__text">{{ t.unsaved }}</span>
          }
          <p-button
            [label]="c.cancel"
            severity="secondary"
            [text]="true"
            [disabled]="pending()"
            (onClick)="cancel()"
          />
          <p-button type="submit" [label]="c.save" [loading]="pending()" />
        </div>
      }
    </form>

    <div class="tb-settings-grid">
      <tb-student-price-card [studentId]="row.id" />

      <p-card [header]="t.connection">
        <tb-student-channels [studentId]="row.id" />
        @if (roomOwner(); as owner) {
          <p class="tb-section-label tb-profile-video">{{ t.video }}</p>
          <tb-room-panel [owner]="owner" [bare]="true" />
        }
      </p-card>

      <tb-student-guardians-card [student]="row" />

      <p-card [header]="t.access">
        <div class="tb-form">
          <div class="tb-field">
            <label for="profile-login">{{ f.login }}</label>
            <input
              pInputText
              id="profile-login"
              readonly
              placeholder=" "
              [value]="row.login ?? f.noLogin"
              aria-describedby="profile-login-hint"
            />
            <small id="profile-login-hint" class="tb-hint">{{ f.loginHint }}</small>
          </div>
          @if (accessLine(); as line) {
            <p class="tb-muted">{{ line }}</p>
          }
          @if (row.status !== 'DEACTIVATED') {
            <div class="tb-form-actions">
              <p-button
                [label]="row.status === 'ACTIVE' ? s.resetPassword : s.newInvite"
                icon="tb-i tb-i-link"
                severity="secondary"
                [loading]="busy()"
                (onClick)="invite.emit()"
              />
              <p-button
                [label]="s.deactivateItem"
                icon="tb-i tb-i-block"
                severity="secondary"
                [disabled]="busy()"
                (onClick)="deactivate.emit()"
              />
            </div>
          } @else {
            <div class="tb-form-actions">
              <p-button
                [label]="s.reactivate"
                icon="tb-i tb-i-replay"
                severity="secondary"
                [loading]="busy()"
                (onClick)="reactivate.emit()"
              />
            </div>
          }
        </div>
      </p-card>
    </div>
  `,
  styles: `
    p {
      margin: 0;
    }

    .tb-profile-form {
      display: flex;
      flex-direction: column;
      gap: var(--tb-gap-section);
      margin-block-end: var(--tb-gap-section);

      > .tb-settings-grid > :where(*) {
        margin-block-end: 0;
      }
    }

    .tb-profile-form__error {
      flex: 1 1 10rem;
    }

    .tb-profile-video {
      margin-block: var(--tb-space-4) var(--tb-space-2);
    }
  `,
})
export class StudentProfileTab {
  protected readonly c = SHARED_T.common;
  protected readonly t = T.profile;
  protected readonly f = T.studentForm;
  protected readonly s = T.students;
  private readonly api = inject(IdentityApi);
  private readonly coursesApi = inject(CoursesApi);

  readonly student = input.required<Student>();
  /** The page is issuing the invitation link. */
  readonly busy = input(false);
  /** The teacher's courses and the student's current one (ADR-0071). */
  readonly courses = input<readonly Course[]>([]);
  readonly courseId = input<string | null>(null);
  /** The course was written: the page shows it in the header. */
  readonly courseChanged = output<string | null>();
  /** «Сохранить» wrote everything: the page puts the student in its list and says so. */
  readonly saved = output<Student>();
  /** A write before a failed one changed the student: the page puts them in its list quietly. */
  readonly updated = output<Student>();
  /** «Новое приглашение» / «Сбросить пароль»: the page issues the link and shows it. */
  readonly invite = output();
  readonly deactivate = output();
  readonly reactivate = output();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    displayName: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.email, Validators.maxLength(254)]],
    phone: ['', [Validators.maxLength(32)]],
    note: ['', [Validators.maxLength(2000)]],
    defaultTopic: ['', [Validators.maxLength(500)]],
    color: new FormControl<LabelColor | null>(null),
    courseId: new FormControl<string | null>(null),
  });
  /** The tag values the form holds (`StudentTagsFields`). */
  protected readonly tags = signal<Readonly<Record<string, string>>>({});
  private readonly value = toSignal(this.form.valueChanges);

  private readonly profileChanged = computed(() => {
    this.value();
    const saved = inputOf(valueOf(this.student(), null));
    const typed = inputOf(this.form.getRawValue());
    return PROFILE_KEYS.some((key) => saved[key] !== typed[key]);
  });
  private readonly tagsChanged = computed(() => !sameTags(this.tags(), this.student().tags));
  private readonly courseDiffers = computed(() => {
    this.value();
    return this.form.controls.courseId.getRawValue() !== this.courseId();
  });
  /** The form differs from the saved student: the save row shows. */
  protected readonly changed = computed(
    () => this.profileChanged() || this.tagsChanged() || this.courseDiffers(),
  );
  /** The saved student the form was filled with. */
  private filledWith: { readonly value: ProfileValue; readonly student: Student } | null = null;

  /** The room is set up for a student who still has access. */
  protected readonly roomOwner = computed<RoomOwnerRef | null>(
    () => {
      const student = this.student();
      return student.status === 'DEACTIVATED'
        ? null
        : { type: 'STUDENT', id: student.id, name: student.displayName };
    },
    // a saved profile is a new object of the same student: the panel keeps its room
    { equal: (a, b) => a?.id === b?.id && a?.name === b?.name },
  );
  /** Until when the issued link works, or that the access is off. */
  protected readonly accessLine = computed(() => {
    const student = this.student();
    if (student.status === 'DEACTIVATED') {
      return this.t.deactivated;
    }
    const invite = student.pendingInvite;
    if (invite === null) {
      return null;
    }
    const until = dayTime(invite.expiresAt);
    return invite.purpose === 'ACTIVATION' ? this.t.invited(until) : this.t.resetting(until);
  });

  constructor() {
    guardUnsaved(() => this.changed());
    // untracked: the colour select reads its own signals when written
    effect(() => {
      const student = this.student();
      const courseId = this.courseId();
      untracked(() => {
        this.refill(student, courseId);
      });
    });
  }

  /**
   * Another student fills the whole form; a newer version of the same one (a write of «Сохранить», a new
   * invitation) fills only the fields not typed in, so typed changes wait for «Сохранить».
   */
  private refill(student: Student, courseId: string | null): void {
    const before = this.filledWith;
    const now = valueOf(student, courseId);
    this.filledWith = { value: now, student };
    const course = this.form.controls.courseId;
    if (before?.student.id !== student.id) {
      this.error.set(null);
      this.form.reset(now);
      this.tags.set(student.tags);
    } else {
      const typed = this.form.getRawValue();
      const keys = [...PROFILE_KEYS, 'courseId'] as const;
      this.form.patchValue(
        Object.fromEntries(
          keys.filter((key) => typed[key] === before.value[key]).map((key) => [key, now[key]]),
        ),
      );
      if (sameTags(this.tags(), before.student.tags)) {
        this.tags.set(student.tags);
      }
    }
    // a former student keeps the course but takes no new one
    if (student.status === 'DEACTIVATED') {
      course.disable({ emitEvent: false });
    } else {
      course.enable({ emitEvent: false });
    }
  }

  protected cancel(): void {
    const student = this.student();
    this.filledWith = null;
    this.refill(student, this.courseId());
  }

  protected save(): void {
    if (!revealErrors(this.form) || !this.changed() || this.pending()) {
      return;
    }
    const student = this.student();
    const typed = this.form.getRawValue();
    let latest: Student | null = null;
    const keep = (written: Student): void => {
      latest = written;
    };
    const writes: Observable<unknown>[] = [];
    if (this.profileChanged()) {
      writes.push(
        this.api.updateStudent(student.id, inputOf(typed), student.version).pipe(tap(keep)),
      );
    }
    if (this.tagsChanged()) {
      writes.push(this.api.setStudentTags(student.id, savedTags(this.tags())).pipe(tap(keep)));
    }
    if (this.courseDiffers()) {
      writes.push(
        this.coursesApi.setStudentCourse(student.id, typed.courseId).pipe(
          tap(() => {
            this.courseChanged.emit(typed.courseId);
          }),
        ),
      );
    }
    this.pending.set(true);
    this.error.set(null);
    concat(...writes).subscribe({
      complete: () => {
        this.pending.set(false);
        this.saved.emit(latest ?? student);
      },
      error: (error: unknown) => {
        this.pending.set(false);
        if (latest !== null) {
          this.updated.emit(latest);
        }
        this.error.set(describeError(error, this.f.failed));
      },
    });
  }
}
