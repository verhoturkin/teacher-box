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
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Button } from 'primeng/button';
import { Card } from 'primeng/card';
import { InputText } from 'primeng/inputtext';
import { Message } from 'primeng/message';
import { StudentPriceCard } from '@features/billing/parts';
import { RoomOwnerRef, RoomPanel } from '@features/meetings/parts';
import { Course, CourseField, CoursesApi } from '@features/textbooks/parts';
import { Observable, concat, tap } from 'rxjs';
import { describeError } from '@core/http/error-messages';
import { guardUnsaved } from '@core/routing/unsaved-changes';
import { LabelColor } from '@core/theme/label-colors';
import { SHARED_T } from '@shared/i18n/texts';
import { FieldErrors, revealErrors } from '@shared/ui/field-errors';
import { IdentityApi, LabelColorField, StudentGroup } from '@features/identity/parts';
import { T } from '../i18n/texts';
import { groupInput } from './group-input';

/** The group's own fields as the form holds them: empty strings for missing values. */
interface DetailsValue {
  readonly name: string;
  readonly defaultTopic: string;
  readonly color: LabelColor | null;
  readonly courseId: string | null;
}

function valueOf(group: StudentGroup, courseId: string | null): DetailsValue {
  return { name: group.name, defaultTopic: group.defaultTopic ?? '', color: group.color, courseId };
}

function trimmed(value: DetailsValue): {
  name: string;
  defaultTopic: string | null;
  color: LabelColor | null;
} {
  const topic = value.defaultTopic.trim();
  return { name: value.name.trim(), defaultTopic: topic === '' ? null : topic, color: value.color };
}

/**
 * The Профиль tab of a group's card (redesign spec §8, 488.11), one form as a student's: «Данные группы» (the
 * name, the default topic, the colour, the course of ADR-0071) with the save row «Отмена» · «Сохранить»
 * stuck to the bottom while the form differs from the saved group; «Сохранить» writes the group, then the
 * course, each only if changed (a failed write keeps the form with the error; a retry repeats only the rest).
 * Leaving with changes asks «Отменить изменения?». Under the form, what applies at once: the lesson price of
 * each member (until 488.12) and the video meeting of the group.
 */
@Component({
  selector: 'tb-group-profile-tab',
  imports: [
    ReactiveFormsModule,
    Button,
    Card,
    InputText,
    Message,
    FieldErrors,
    LabelColorField,
    RoomPanel,
    StudentPriceCard,
    CourseField,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tb-group-profile">
      <p-card [header]="t.details">
        <form tbFieldErrors class="tb-form" [formGroup]="form" (ngSubmit)="save()">
          <div class="tb-field tb-field--required">
            <label for="group-profile-name">{{ f.name }}</label>
            <input
              pInputText
              id="group-profile-name"
              formControlName="name"
              autocomplete="off"
              aria-required="true"
            />
          </div>
          <div class="tb-field">
            <label for="group-profile-topic">{{ f.defaultTopic }}</label>
            <input
              pInputText
              id="group-profile-topic"
              formControlName="defaultTopic"
              autocomplete="off"
              aria-describedby="group-profile-topic-hint"
            />
            <small id="group-profile-topic-hint" class="tb-hint">{{ f.defaultTopicHint }}</small>
          </div>
          <tb-label-color-field inputId="group-profile-color" [control]="form.controls.color" />
          <tb-course-field
            kind="GROUP"
            [inputId]="'course-' + group().id"
            [control]="form.controls.courseId"
            [courses]="courses()"
          />
          @if (changed()) {
            <div class="tb-save-row tb-bottom-actions" role="status">
              @if (error(); as message) {
                <p-message severity="error" styleClass="tb-form-message tb-group-profile__error">{{
                  message
                }}</p-message>
              } @else {
                <span class="tb-save-row__text">{{ p.unsaved }}</span>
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
      </p-card>

      <tb-student-price-card [groupId]="group().id" />

      <tb-room-panel [owner]="roomOwner()" />
    </div>
  `,
  styles: `
    .tb-group-profile {
      display: flex;
      flex-direction: column;
      gap: var(--tb-space-4);
    }

    .tb-group-profile__error {
      flex: 1 1 10rem;
    }
  `,
})
export class GroupProfileTab {
  protected readonly c = SHARED_T.common;
  protected readonly t = T.groupProfile;
  protected readonly p = T.profile;
  protected readonly f = T.groupForm;
  private readonly api = inject(IdentityApi);
  private readonly coursesApi = inject(CoursesApi);

  readonly group = input.required<StudentGroup>();
  /** The teacher's courses and the group's current one (ADR-0071). */
  readonly courses = input<readonly Course[]>([]);
  readonly courseId = input<string | null>(null);
  /** The course was written: the page shows it in the header. */
  readonly courseChanged = output<string | null>();
  /** The group's fields were written: the page puts the group in its list. */
  readonly saved = output<StudentGroup>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    defaultTopic: ['', [Validators.maxLength(500)]],
    color: new FormControl<LabelColor | null>(null),
    courseId: new FormControl<string | null>(null),
  });
  private readonly value = toSignal(this.form.valueChanges);
  /** The group's own fields differ from the saved group. */
  private readonly groupChanged = computed(() => {
    this.value();
    const saved = trimmed(valueOf(this.group(), null));
    const typed = trimmed(this.form.getRawValue());
    return (
      saved.name !== typed.name ||
      saved.defaultTopic !== typed.defaultTopic ||
      saved.color !== typed.color
    );
  });
  private readonly courseDiffers = computed(() => {
    this.value();
    return this.form.controls.courseId.getRawValue() !== this.courseId();
  });
  /** The form differs from the saved group: the save row shows. */
  protected readonly changed = computed(() => this.groupChanged() || this.courseDiffers());
  /** The saved values the form was filled with. */
  private filledWith: { readonly id: string; readonly value: DetailsValue } | null = null;

  /** The room is set up for a group that is not archived. */
  protected readonly roomOwner = computed<RoomOwnerRef | null>(
    () => {
      const group = this.group();
      return group.archivedAt === null ? { type: 'GROUP', id: group.id, name: group.name } : null;
    },
    // a saved group is a new object of the same group: the panel keeps its room
    { equal: (a, b) => a?.id === b?.id && a?.name === b?.name },
  );

  constructor() {
    guardUnsaved(() => this.changed());
    // untracked: the colour select reads its own signals when written
    effect(() => {
      const group = this.group();
      const courseId = this.courseId();
      untracked(() => {
        this.refill(group, courseId);
      });
    });
  }

  /** Another group fills the whole form; a newer version of the same one only the fields not typed in. */
  private refill(group: StudentGroup, courseId: string | null): void {
    const before = this.filledWith;
    const now = valueOf(group, courseId);
    this.filledWith = { id: group.id, value: now };
    if (before?.id !== group.id) {
      this.error.set(null);
      this.form.reset(now);
    } else {
      const typed = this.form.getRawValue();
      const keys = ['name', 'defaultTopic', 'color', 'courseId'] as const;
      this.form.patchValue(
        Object.fromEntries(
          keys.filter((key) => typed[key] === before.value[key]).map((key) => [key, now[key]]),
        ),
      );
    }
    // an archived group keeps the course but takes no new one
    const course = this.form.controls.courseId;
    if (group.archivedAt === null) {
      course.enable({ emitEvent: false });
    } else {
      course.disable({ emitEvent: false });
    }
  }

  protected cancel(): void {
    this.filledWith = null;
    this.refill(this.group(), this.courseId());
  }

  protected save(): void {
    if (!revealErrors(this.form) || !this.changed() || this.pending()) {
      return;
    }
    const group = this.group();
    const typed = this.form.getRawValue();
    const writes: Observable<unknown>[] = [];
    if (this.groupChanged()) {
      writes.push(
        this.api.updateGroup(group.id, groupInput(group, trimmed(typed)), group.version).pipe(
          tap((saved) => {
            this.saved.emit(saved);
          }),
        ),
      );
    }
    if (this.courseDiffers()) {
      writes.push(
        this.coursesApi.setGroupCourse(group.id, typed.courseId).pipe(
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
      },
      error: (error: unknown) => {
        this.pending.set(false);
        this.error.set(describeError(error, this.f.failed));
      },
    });
  }
}
