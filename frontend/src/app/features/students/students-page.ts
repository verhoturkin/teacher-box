import { NgTemplateOutlet } from '@angular/common';
import { dayTime } from '@shared/dates/day-label';
import { ListRow } from '@shared/ui/list-row';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, ReplaySubject, catchError, forkJoin, of, race, take, timer } from 'rxjs';
import { MenuItem } from 'primeng/api';
import { Button } from 'primeng/button';
import { Menu } from 'primeng/menu';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { BillingApi } from '@features/billing/parts';
import { HelpButton } from '@features/help/parts';
import { NotificationsApi } from '@features/notifications/parts';
import { ScheduleApi, ScheduledLesson } from '@features/schedule/parts';
import { Course, CourseLinks, CoursesApi } from '@features/textbooks/parts';
import { quietContext } from '@core/http/api-error.interceptor';
import { injectMobile } from '@core/layout/mobile';
import { openOnCreate } from '@core/routing/create-param';
import { pageDetail } from '@core/routing/page-detail';
import { readQuery, writeQuery } from '@core/routing/query-state';
import { Snackbar } from '@core/snackbar/snackbar';
import { labelKey } from '@core/theme/label-colors';
import { toIsoDate } from '@shared/dates/iso-date';
import { formatMoney } from '@shared/money/money';
import { Avatar } from '@shared/ui/avatar';
import { ButtonAttributes } from '@shared/ui/button-attributes';
import { Busy } from '@shared/ui/busy';
import { Confirm } from '@shared/ui/confirm';
import { EmptyState } from '@shared/ui/empty-state';
import { FilterChip, FilterChips, FilterMenuChip } from '@shared/ui/filter-chips';
import { LoadState } from '@shared/ui/load-state';
import { LoadStateView } from '@shared/ui/load-state-view';
import { PageHeader } from '@shared/ui/page-header';
import { Pane, Panes, injectListDetail } from '@shared/ui/panes';
import { SearchField } from '@shared/ui/search-field';
import {
  CreatedStudent,
  IdentityApi,
  IssuedInvite,
  Student,
  StudentGroup,
  StudentTag,
  TeacherColors,
} from '@features/identity/parts';
import { GroupCard } from './groups/group-card';
import { GroupFormDialog } from './groups/group-form-dialog';
import { T } from './i18n/texts';
import { InviteLinkDialog } from './invite-link-dialog';
import {
  GroupRow,
  ROSTER_FILTERS,
  RosterFilter,
  RosterRow,
  StudentRow,
  filterRows,
  isOff,
  lessonWhen,
  rosterRows,
} from './roster';
import { cardTab, groupTab, injectLeaveCheck } from './card-tabs';
import { StudentCard, channelNames } from './student-card';
import { StudentFormDialog } from './student-form-dialog';
import { INVITE_PURPOSE_LABELS, STATUS_LABELS, STATUS_SEVERITIES } from './student-status';

/** How far ahead the list looks for the nearest lesson of each row. */
const LESSON_DAYS = 28;
const DAY_MS = 86_400_000;
/**
 * How long the skeleton waits for the balances, messengers and lessons after the roster is
 * there: the rows appear whole, not filling in; a slow extra read does not hold the list longer.
 */
const EXTRAS_WAIT_MS = 300;

/** The links with the owner's current course set; `null` — none. */
function withLink(
  links: ReadonlyMap<string, string>,
  ownerId: string,
  courseId: string | null,
): ReadonlyMap<string, string> {
  const next = new Map(links);
  if (courseId === null) {
    next.delete(ownerId);
  } else {
    next.set(ownerId, courseId);
  }
  return next;
}

/** The short name of a tag on the chip: «Уровень английского» → «Уровень». */
function shortName(name: string): string {
  return name.length > 12 ? (name.split(' ')[0] ?? name) : name;
}

/** What the list takes from the other features; `null` — that read failed, the list goes without it. */
interface Extras {
  readonly balances: ReadonlyMap<string, number> | null;
  readonly currency: string;
  readonly messengers: ReadonlySet<string> | null;
  /** The connected messengers by student (`ChannelType` names). */
  readonly channels: ReadonlyMap<string, readonly string[]> | null;
  readonly lessons: readonly ScheduledLesson[] | null;
}

function orNull<T>(source: Observable<T>): Observable<T | null> {
  return source.pipe(catchError(() => of(null)));
}

/**
 * Teacher: students and groups in one list-detail (redesign spec §8, `/teacher/students[/:studentId]`,
 * `/teacher/groups/:groupId`): the list with the search and the filter chips in the fixed pane, the card
 * of the chosen student or group beside it; on compact and medium the route shows one of them and the card
 * has «back» to the list.
 */
@Component({
  selector: 'tb-students-page',
  imports: [
    ListRow,
    NgTemplateOutlet,
    SearchField,
    Avatar,
    EmptyState,
    FilterChips,
    HelpButton,
    ReactiveFormsModule,
    RouterLink,
    Button,
    Menu,
    Tag,
    Tooltip,
    ButtonAttributes,
    GroupCard,
    GroupFormDialog,
    InviteLinkDialog,
    StudentCard,
    StudentFormDialog,
    LoadStateView,
    PageHeader,
    Panes,
    Pane,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <tb-panes>
      @if (layout.list()) {
        <tb-pane kind="fixed" resizeKey="students" [label]="t.list">
          <div tbPaneHeader>
            <tb-page-header [title]="t.title">
              <tb-help-button help topic="teacher/students" />
              @if (state.ready()) {
                @if (!mobile()) {
                  <span meta class="tb-muted">{{ summary() }}</span>
                }
              }
              <!-- wider, the rail's «Создать» is the page's FAB (spec §1 principle 5) -->
              @if (mobile()) {
                <p-button
                  class="tb-page-fab"
                  [label]="t.add"
                  icon="tb-i tb-i-person_add"
                  (onClick)="openCreate()"
                />
              }
            </tb-page-header>

            <div class="tb-roster__filters">
              <tb-search-field [formControl]="search" [label]="t.search" />
              <tb-filter-chips
                [label]="t.filters"
                [chips]="chips()"
                [value]="chipValue()"
                [menu]="tagChip()"
                (valueChange)="setFilter($event)"
              />
            </div>
          </div>
          <tb-load-state [state]="state" [what]="t.what" [skeleton]="true" (retry)="load()">
            @if (visibleRows().length > 0) {
              <ul class="tb-list tb-list--clamp tb-list--own-trail" [attr.aria-label]="t.title">
                @for (row of visibleRows(); track row.kind + row.id) {
                  <li tbListRow [class.tb-list__item--current]="isCurrent(row)">
                    @if (row.kind === 'student') {
                      <tb-avatar
                        [attr.data-tb-label]="colorOf(row)"
                        [name]="row.name"
                        [photo]="row.student.avatar"
                      />
                    } @else {
                      <span
                        class="tb-list__lead"
                        [attr.data-tb-label]="colorOf(row)"
                        aria-hidden="true"
                        ><i class="tb-i tb-i-group"></i
                      ></span>
                    }
                    <div class="tb-list__text">
                      <a
                        class="tb-list__title tb-list__link"
                        [routerLink]="linkOf(row)"
                        [attr.aria-current]="isCurrent(row) ? 'page' : null"
                        >{{ row.name }}</a
                      >
                      @if (supporting(row); as line) {
                        <span class="tb-list__supporting">{{ line }}</span>
                      }
                    </div>
                    @if (hasTrail(row)) {
                      <div class="tb-list__trail tb-list__trail--icons">
                        @if (row.kind === 'student') {
                          @if (debtOf(row); as debt) {
                            <span class="tb-roster__debt"
                              ><span aria-hidden="true">{{ debt.shown }}</span
                              ><span class="tb-sr-only">{{ debt.spoken }}</span></span
                            >
                          } @else {
                            <!-- one status on the right (spec §8): the debt, or else the tag -->
                            <p-tag
                              [value]="statusLabels[row.student.status]"
                              [severity]="statusSeverities[row.student.status]"
                              [pTooltip]="inviteHint(row.student)"
                            />
                          }
                        } @else {
                          <p-tag [value]="tg.archived" severity="secondary" />
                        }
                      </div>
                    }
                  </li>
                }
              </ul>
            } @else if (students().length === 0 && filter() !== 'groups') {
              <tb-empty-state icon="tb-i-person_add" [title]="t.emptyTitle" [hint]="t.emptyHint" />
            } @else if (filter() === 'groups' && groups().length === 0) {
              <tb-empty-state icon="tb-i-group" [title]="tg.emptyTitle" [hint]="tg.emptyHint" />
            } @else if (tagFilter(); as active) {
              <tb-empty-state
                icon="tb-i-search"
                [title]="t.tagNotFoundTitle(active.tag.name, active.value.label)"
                [hint]="t.tagNotFoundHint"
              >
                <p-button
                  [label]="t.resetFilter"
                  severity="secondary"
                  [text]="true"
                  (onClick)="setTag(null)"
                />
              </tb-empty-state>
            } @else {
              <tb-empty-state
                icon="tb-i-search"
                [title]="t.notFoundTitle"
                [hint]="t.notFoundHint"
              />
            }
          </tb-load-state>
        </tb-pane>
      }
      @if (layout.detail()) {
        <tb-pane [label]="detailTitle()">
          <!-- «⋮» of the open card: in the page header on one pane, in the card's own header beside the list -->
          <ng-template #actions>
            @if (selected(); as row) {
              @if (row.kind === 'group') {
                <p-button
                  icon="tb-i tb-i-more_vert"
                  [text]="true"
                  [rounded]="true"
                  severity="secondary"
                  [pTooltip]="t.actions(row.name)"
                  [ariaLabel]="t.actions(row.name)"
                  [loading]="busy.is(row.id)"
                  [tbAttributes]="{
                    'aria-haspopup': 'menu',
                    'aria-expanded': menuFor() === row ? 'true' : 'false',
                  }"
                  (onClick)="openMenu(row, $event)"
                />
              }
            }
          </ng-template>
          @if (layout.single()) {
            <tb-page-header
              tbPaneHeader
              [title]="detailTitle()"
              back="/teacher/students"
              [backLabel]="t.all"
            >
              <ng-container [ngTemplateOutlet]="actions" />
            </tb-page-header>
          }
          @if (selected(); as row) {
            @if (row.kind === 'student') {
              <tb-student-card
                [student]="row"
                [currency]="extras().currency"
                [channels]="selectedChannels()"
                [tab]="cardTab()"
                [single]="layout.single()"
                [busy]="busy.is(row.id)"
                [courses]="courses()"
                [courseId]="studentCourses().get(row.id) ?? null"
                (courseChanged)="setStudentCourse(row.id, $event)"
                (changed)="loadExtras()"
                (saved)="onUpdated($event)"
                (updated)="onStored($event)"
                (tagsSaved)="onStored($event)"
                (invite)="reissueInvite(row.student)"
                (deactivate)="confirmDeactivate(row.student)"
                (reactivate)="reactivate(row.student)"
              />
            } @else {
              <tb-group-card
                [group]="row.group"
                [students]="students()"
                [tab]="groupCardTab()"
                [single]="layout.single()"
                [busy]="busy.is(row.id)"
                [menuOpen]="menuFor() === row"
                [courses]="courses()"
                [courseId]="groupCourses().get(row.id) ?? null"
                (courseChanged)="setGroupCourse(row.id, $event)"
                (more)="openMenu(row, $event)"
                (changed)="loadExtras()"
                (saved)="onGroupSaved($event)"
              />
            }
          } @else if (state.ready()) {
            @if (open()) {
              <tb-empty-state
                icon="tb-i-search"
                [title]="groupId() === undefined ? t.missingStudent : t.missingGroup"
                [hint]="t.missingHint"
              />
            } @else {
              <tb-empty-state icon="tb-i-group" [title]="t.pickTitle" [hint]="t.pickHint" />
            }
          }
        </tb-pane>
      }
    </tb-panes>

    <p-menu
      #menu
      [model]="menuItems()"
      [popup]="true"
      appendTo="body"
      (onHide)="menuFor.set(null)"
    />
    <tb-student-form-dialog
      [(visible)]="formVisible"
      (created)="onCreated($event)"
      (createGroup)="openCreateGroup()"
    />
    <tb-invite-link-dialog
      [(visible)]="inviteVisible"
      [invite]="invite()"
      [studentName]="inviteStudentName()"
    />
    <tb-group-form-dialog
      [(visible)]="groupFormVisible"
      [students]="students()"
      [courses]="courses()"
      (created)="onGroupCreated($event.group, $event.courseId)"
    />
  `,
  styles: `
    /* from expanded the pane does not scroll as a whole: its list does (our decision) */
    .tb-roster__filters {
      display: flex;
      flex-direction: column;
      gap: var(--tb-space-3);
      margin-block-end: var(--tb-space-4);
    }

    .tb-roster__debt {
      color: var(--p-md-error);
      font: var(--tb-type-title-m);
      letter-spacing: var(--tb-tracking-title-m);
      white-space: nowrap;
    }
  `,
})
export class StudentsPage implements OnInit {
  protected readonly mobile = injectMobile();
  protected readonly t = T.students;
  protected readonly tg = T.groups;
  protected readonly busy = new Busy();
  private readonly api = inject(IdentityApi);
  private readonly billing = inject(BillingApi);
  private readonly notifications = inject(NotificationsApi);
  private readonly schedule = inject(ScheduleApi);
  private readonly coursesApi = inject(CoursesApi);
  private readonly colors = inject(TeacherColors);
  private readonly confirm = inject(Confirm);
  private readonly snackbar = inject(Snackbar);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly mayLeave = injectLeaveCheck();
  private readonly menu = viewChild.required<Menu>('menu');

  /** Route parameter: the student whose card is open. */
  readonly studentId = input<string>();
  /** Route parameter: the group whose card is open. */
  readonly groupId = input<string>();
  /** Query parameter: the tab of the card (Занятия when missing). */
  readonly tab = input<string>();

  protected readonly statusLabels = STATUS_LABELS;
  protected readonly statusSeverities = STATUS_SEVERITIES;

  protected readonly students = signal<Student[]>([]);
  protected readonly groups = signal<StudentGroup[]>([]);
  /** The teacher's courses and the current ones of students and groups (ADR-0071). */
  protected readonly courses = signal<readonly Course[]>([]);
  protected readonly studentCourses = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly groupCourses = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly extras = signal<Extras>({
    balances: null,
    currency: 'RUB',
    messengers: null,
    channels: null,
    lessons: null,
  });
  /** The moment the lessons were read: the nearest lesson is the nearest from it. */
  private readonly now = signal(Date.now());

  protected readonly state = new LoadState();
  protected readonly search = new FormControl('', { nonNullable: true });
  private readonly query = toSignal(this.search.valueChanges, { initialValue: '' });
  protected readonly filter = signal<RosterFilter>(
    readQuery(this.route, 'filter', ROSTER_FILTERS) ?? 'all',
  );

  /** The tags of the teacher (the chip «Теги»); none — no chip. */
  protected readonly tags = signal<readonly StudentTag[]>([]);
  /** The value of the tag filter, kept in the address as `?tag=`; `null` — no tag filter. */
  protected readonly tagValue = signal<string | null>(
    this.route.snapshot.queryParamMap.get('tag') ?? null,
  );
  /** The tag filter in force with its tag and value; `null` — none, or the value is not known. */
  protected readonly tagFilter = computed(() => {
    const id = this.tagValue();
    for (const tag of this.tags()) {
      const value = tag.values.find((item) => item.id === id);
      if (value !== undefined) {
        return { tag, value };
      }
    }
    return null;
  });
  /** A tag filter takes the place of the chips: none of them is chosen while it is in force. */
  protected readonly chipValue = computed<RosterFilter | 'tag'>(() =>
    this.tagValue() === null ? this.filter() : 'tag',
  );

  protected readonly rows = computed(() => {
    const extras = this.extras();
    return rosterRows(
      {
        students: this.students(),
        groups: this.groups(),
        balances: extras.balances,
        messengers: extras.messengers,
        lessons: extras.lessons,
      },
      this.now(),
    );
  });
  protected readonly visibleRows = computed(() =>
    filterRows(this.rows(), this.filter(), this.query(), this.tagValue()),
  );
  protected readonly chips = computed<FilterChip<RosterFilter>[]>(() => {
    const chips = this.t.chips;
    return [
      { value: 'all', label: chips.all },
      { value: 'groups', label: chips.groups },
      { value: 'deactivated', label: chips.deactivated },
    ];
  });
  /** «Теги» over the list: tag → value with the number of students; on a phone the one in force leads with «×». */
  protected readonly tagChip = computed<FilterMenuChip | null>(() => {
    const tags = this.tags();
    if (tags.length === 0) {
      return null;
    }
    const active = this.tagFilter();
    const current = this.students().filter((student) => student.status !== 'DEACTIVATED');
    const items: MenuItem[] = tags.map((tag) => ({
      label: tag.name,
      icon: tag.useInAi ? 'tb-i tb-i-auto_awesome' : 'tb-i tb-i-sell',
      items: tag.values.map((value) => ({
        label: `${value.label} · ${String(current.filter((student) => student.tags[tag.id] === value.id).length)}`,
        command: () => {
          this.setTag(value.id);
        },
      })),
    }));
    const mobile = this.mobile();
    return {
      label:
        active === null
          ? this.t.tagChip
          : this.t.tagChipSet(shortName(active.tag.name), active.value.label),
      icon: 'sell',
      selected: active !== null,
      items,
      first: mobile && active !== null,
      clear: mobile
        ? () => {
            this.setTag(null);
          }
        : undefined,
      clearLabel: this.t.tagFilterClear,
    };
  });
  /** «8 учеников · 2 группы»: the current ones. */
  protected readonly summary = computed(() => {
    const current = this.rows().filter((row) => !isOff(row));
    return this.t.summary(
      current.filter((row) => row.kind === 'student').length,
      current.filter((row) => row.kind === 'group').length,
    );
  });

  /** The route has a card: a student or a group. */
  protected readonly open = computed(
    () => this.studentId() !== undefined || this.groupId() !== undefined,
  );
  protected readonly layout = injectListDetail(() => this.open());
  /** The row of the open card; `null` — none, or not (yet) known. */
  protected readonly selected = computed<RosterRow | null>(() => {
    const studentId = this.studentId();
    const groupId = this.groupId();
    return (
      this.rows().find((row) =>
        row.kind === 'student' ? row.id === studentId : row.id === groupId,
      ) ?? null
    );
  });
  protected readonly cardTab = computed(() => cardTab(this.tab()));
  protected readonly groupCardTab = computed(() => groupTab(this.tab()));
  /** The messengers of the open student's card; a student missing from the read has none. */
  protected readonly selectedChannels = computed(() => {
    const row = this.selected();
    const channels = this.extras().channels;
    return row === null || channels === null ? null : channelNames(channels.get(row.id) ?? []);
  });
  protected readonly detailTitle = computed(() => this.selected()?.name ?? this.t.title);

  /** The row whose «⋮» menu is open: one popup menu serves every row. */
  protected readonly menuFor = signal<RosterRow | null>(null);
  protected readonly menuItems = computed<MenuItem[]>(() => {
    const row = this.menuFor();
    if (row === null) {
      return [];
    }
    return row.kind === 'group' ? this.groupActions(row.group) : [];
  });

  protected readonly formVisible = signal(false);
  protected readonly inviteVisible = signal(false);
  protected readonly invite = signal<IssuedInvite | null>(null);
  protected readonly inviteStudentName = signal('');
  protected readonly groupFormVisible = signal(false);

  constructor() {
    openOnCreate('student', () => {
      this.openCreate();
    });
    pageDetail(() => (this.open() ? this.selected()?.name : null));
  }

  /** Emits once the extras are answered (or failed); replays for a retry of the roster. */
  private readonly extrasSettled = new ReplaySubject<void>(1);

  ngOnInit(): void {
    this.load();
    this.loadExtras();
  }

  protected load(): void {
    forkJoin({
      students: this.api.listStudents(quietContext()),
      groups: this.api.listGroups(quietContext()),
      extras: race(this.extrasSettled.pipe(take(1)), timer(EXTRAS_WAIT_MS)),
    })
      .pipe(this.state.track())
      .subscribe(({ students, groups }) => {
        this.students.set(students);
        this.groups.set(groups);
      });
    // without the courses (a failed read) the cards have no «Курс» chip and an empty select
    forkJoin({
      courses: orNull(this.coursesApi.list(quietContext())),
      links: orNull(this.coursesApi.links(quietContext())),
    }).subscribe(({ courses, links }) => {
      this.courses.set(courses ?? []);
      this.setLinks(links);
    });
    // without the tags (a failed read) the chip is simply missing, the list works; text tags filter nothing
    orNull(this.api.listTags(quietContext())).subscribe((tags) => {
      this.tags.set((tags ?? []).filter((tag) => tag.kind === 'LIST'));
      if (tags !== null && this.tagValue() !== null && this.tagFilter() === null) {
        this.setTag(null);
      }
    });
  }

  /** Balances, messengers and lessons: without them the rows only lose their supporting details. */
  protected loadExtras(): void {
    const today = new Date();
    forkJoin({
      overview: orNull(this.billing.overview(quietContext())),
      messengers: orNull(this.notifications.studentMessengers()),
      lessons: orNull(
        this.schedule.lessons(
          toIsoDate(today),
          toIsoDate(new Date(today.getTime() + LESSON_DAYS * DAY_MS)),
        ),
      ),
    }).subscribe(({ overview, messengers, lessons }) => {
      this.now.set(Date.now());
      this.extras.set({
        balances:
          overview === null
            ? null
            : new Map(overview.students.map((student) => [student.studentId, student.balance])),
        currency: overview?.currency ?? 'RUB',
        messengers:
          messengers === null
            ? null
            : new Set(
                messengers
                  .filter((student) => student.channels.length > 0)
                  .map((student) => student.studentId),
              ),
        channels:
          messengers === null
            ? null
            : new Map(
                messengers.map((student) => [
                  student.studentId,
                  student.channels.map((channel) => channel.channel),
                ]),
              ),
        lessons,
      });
      this.extrasSettled.next();
    });
  }

  protected linkOf(row: RosterRow): string[] {
    return row.kind === 'student' ? ['/teacher/students', row.id] : ['/teacher/groups', row.id];
  }

  /** The row of the open card is marked beside it (from expanded). */
  protected isCurrent(row: RosterRow): boolean {
    return !this.layout.single() && this.selected() === row;
  }

  protected colorOf(row: RosterRow): string | null {
    const color = row.kind === 'student' ? row.student.color : row.group.color;
    return color === null ? null : labelKey(color);
  }

  /** «вт 17:00 · аванс 1 500 ₽»; a group — «2 участника · пн 16:00». */
  protected supporting(row: RosterRow): string {
    return (row.kind === 'student' ? this.studentLine(row) : this.groupLine(row)).join(' · ');
  }

  private studentLine(row: StudentRow): string[] {
    if (isOff(row)) {
      return [];
    }
    const parts = [this.nextLine(row.next)].filter((part) => part !== null);
    if (row.balance !== null && row.balance > 0) {
      parts.push(this.t.prepaid(this.money(row.balance)));
    }
    return parts;
  }

  private groupLine(row: GroupRow): string[] {
    // the count, not the names: a big group keeps one row high (the names are on «Участники»)
    const count = row.group.members.length;
    const parts = [count === 0 ? this.tg.nobody : T.groupCard.members(count)];
    const next = isOff(row) ? null : this.nextLine(row.next);
    return next === null ? parts : [...parts, next];
  }

  /** The nearest lesson, «нет занятий», or nothing when the lessons are not known. */
  private nextLine(next: string | null): string | null {
    if (next !== null) {
      return lessonWhen(next, this.now());
    }
    return this.extras().lessons === null ? null : this.t.noLessons;
  }

  protected debtOf(row: StudentRow): { shown: string; spoken: string } | null {
    if (row.balance === null || row.balance >= 0) {
      return null;
    }
    return { shown: this.money(row.balance), spoken: this.t.debt(this.money(-row.balance)) };
  }

  /** The right column is shown only for a debt, a status other than active or an archived group. */
  protected hasTrail(row: RosterRow): boolean {
    if (row.kind === 'group') {
      return !!row.group.archivedAt;
    }
    return this.debtOf(row) !== null || row.student.status !== 'ACTIVE';
  }

  private money(amount: number): string {
    return formatMoney(amount, this.extras().currency);
  }

  /** The tooltip of the status: until when the issued link works. */
  protected inviteHint(student: Student): string {
    const invite = student.pendingInvite;
    if (invite === null) {
      return '';
    }
    const until = dayTime(invite.expiresAt);
    return this.t.inviteUntil(INVITE_PURPOSE_LABELS[invite.purpose], until);
  }

  protected openMenu(row: RosterRow, event: Event): void {
    this.menuFor.set(row);
    this.menu().toggle(event);
  }

  protected openCreate(): void {
    this.formVisible.set(true);
  }

  protected openCreateGroup(): void {
    this.groupFormVisible.set(true);
  }

  /** A new student: their card opens on Профиль to fill in the rest, over it the invitation link. */
  protected onCreated(created: CreatedStudent): void {
    this.students.update((students) => [...students, created.student]);
    this.colors.rememberStudent(created.student);
    void this.router.navigate(['/teacher/students', created.student.id], {
      queryParams: { tab: 'profile' },
    });
    this.showInvite(created.student, created.invite);
  }

  /** The chip is kept in the address (`?filter=`), so «Назад» from a card and a reload bring it back. */
  protected setFilter(filter: RosterFilter | 'tag'): void {
    if (filter === 'tag') {
      return;
    }
    this.filter.set(filter);
    this.tagValue.set(null);
    writeQuery(this.router, this.route, { filter: filter === 'all' ? null : filter, tag: null });
  }

  /** A tag value chosen (`?tag=`): it replaces the chips, groups have no tags and drop out; `null` — back to Все. */
  protected setTag(valueId: string | null): void {
    this.tagValue.set(valueId);
    this.filter.set('all');
    writeQuery(this.router, this.route, { filter: null, tag: valueId });
  }

  protected onUpdated(student: Student): void {
    this.onStored(student);
    this.snackbar.success(this.t.saved(student.displayName));
  }

  /** A part of the profile was written before a failed write: the list takes it quietly. */
  protected onStored(student: Student): void {
    this.replaceStudent(student);
    this.colors.rememberStudent(student);
  }

  /** A Профиль with unsaved changes asks «Отменить изменения?» before another student or page (488.11). */
  canLeave(): boolean | Promise<boolean> {
    return this.mayLeave();
  }

  protected setStudentCourse(studentId: string, courseId: string | null): void {
    this.studentCourses.update((links) => withLink(links, studentId, courseId));
  }

  protected setGroupCourse(groupId: string, courseId: string | null): void {
    this.groupCourses.update((links) => withLink(links, groupId, courseId));
  }

  private setLinks(links: CourseLinks | null): void {
    this.studentCourses.set(
      new Map((links?.students ?? []).map((link) => [link.studentId, link.courseId])),
    );
    this.groupCourses.set(
      new Map((links?.groups ?? []).map((link) => [link.groupId, link.courseId])),
    );
  }

  /** A new group: its card opens on Профиль to set the price and the rest. */
  protected onGroupCreated(group: StudentGroup, courseId: string | null = null): void {
    this.setGroupCourse(group.id, courseId);
    this.groups.update((groups) => [...groups, group]);
    this.colors.rememberGroup(group);
    this.snackbar.success(this.tg.saved);
    void this.router.navigate(['/teacher/groups', group.id], { queryParams: { tab: 'profile' } });
  }

  /** The card saved the members or the profile of the group. */
  protected onGroupSaved(group: StudentGroup): void {
    this.replaceGroup(group);
    this.colors.rememberGroup(group);
  }

  protected reissueInvite(student: Student): void {
    this.busy.guard(student.id, this.api.reissueInvite(student.id)).subscribe((invite) => {
      this.replaceStudent({
        ...student,
        pendingInvite: { purpose: invite.purpose, expiresAt: invite.expiresAt },
      });
      this.showInvite(student, invite);
    });
  }

  protected async confirmDeactivate(student: Student): Promise<void> {
    if (
      await this.confirm.danger({
        header: this.t.deactivateHeader,
        message: this.t.deactivateMessage(student.displayName),
        acceptLabel: this.t.deactivate,
      })
    ) {
      this.api.deactivate(student.id).subscribe((saved) => {
        this.replaceStudent(saved);
      });
    }
  }

  protected reactivate(student: Student): void {
    this.busy.guard(student.id, this.api.reactivate(student.id)).subscribe((saved) => {
      this.replaceStudent(saved);
    });
  }

  private async confirmArchive(group: StudentGroup): Promise<void> {
    if (
      await this.confirm.danger({
        header: this.tg.archiveHeader,
        message: this.tg.archiveMessage(group.name),
        acceptLabel: this.tg.archive,
      })
    ) {
      this.api.archiveGroup(group.id).subscribe((saved) => {
        this.replaceGroup(saved);
      });
    }
  }

  private restore(group: StudentGroup): void {
    this.busy.guard(group.id, this.api.restoreGroup(group.id)).subscribe((saved) => {
      this.replaceGroup(saved);
    });
  }

  private groupActions(group: StudentGroup): MenuItem[] {
    return [
      group.archivedAt === null
        ? {
            label: this.tg.archiveItem,
            icon: 'tb-i tb-i-inbox',
            styleClass: 'tb-menu-item--danger',
            command: () => {
              void this.confirmArchive(group);
            },
          }
        : {
            label: this.tg.restore,
            icon: 'tb-i tb-i-replay',
            command: () => {
              this.restore(group);
            },
          },
    ];
  }

  private showInvite(student: Student, invite: IssuedInvite): void {
    this.inviteStudentName.set(student.displayName);
    this.invite.set(invite);
    this.inviteVisible.set(true);
  }

  protected replaceStudent(saved: Student): void {
    this.students.update((students) =>
      students.map((student) => (student.id === saved.id ? saved : student)),
    );
  }

  private replaceGroup(saved: StudentGroup): void {
    this.groups.update((groups) => groups.map((group) => (group.id === saved.id ? saved : group)));
  }
}
