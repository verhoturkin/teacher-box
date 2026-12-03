import { dayTime } from '@shared/dates/day-label';
import type { ScheduledLesson } from '@features/schedule/parts';
import { Student, StudentGroup } from '@features/identity/parts';

/** The chips over the list of students and groups (redesign spec §8). */
export type RosterFilter = 'all' | 'groups' | 'deactivated';

export const ROSTER_FILTERS: readonly RosterFilter[] = ['all', 'groups', 'deactivated'];

/** A student in the list with what the other features know of them; `null` — not known (not loaded). */
export interface StudentRow {
  readonly kind: 'student';
  readonly id: string;
  readonly name: string;
  readonly student: Student;
  /** Paid minus charged, minor units: negative is debt. */
  readonly balance: number | null;
  /** The student connected a messenger. */
  readonly messenger: boolean | null;
  /** The start of the nearest planned lesson (with the student alone or in a group). */
  readonly next: string | null;
}

/** A group in the same list. */
export interface GroupRow {
  readonly kind: 'group';
  readonly id: string;
  readonly name: string;
  readonly group: StudentGroup;
  /** The start of the nearest planned lesson of the group. */
  readonly next: string | null;
}

export type RosterRow = StudentRow | GroupRow;

/** What the list is made of: its own students and groups and the reads of other features (`null` — failed). */
export interface RosterData {
  readonly students: readonly Student[];
  readonly groups: readonly StudentGroup[];
  /** Balances by student (billing overview). */
  readonly balances: ReadonlyMap<string, number> | null;
  /** Current students with a connected messenger (notifications); the others have none. */
  readonly messengers: ReadonlySet<string> | null;
  /** Lessons of the next weeks (schedule). */
  readonly lessons: readonly ScheduledLesson[] | null;
}

function nextLesson(
  lessons: readonly ScheduledLesson[] | null,
  takes: (lesson: ScheduledLesson) => boolean,
  now: number,
): string | null {
  if (lessons === null) {
    return null;
  }
  let next: string | null = null;
  for (const lesson of lessons) {
    if (
      lesson.status === 'SCHEDULED' &&
      new Date(lesson.endsAt).getTime() > now &&
      takes(lesson) &&
      (next === null || lesson.startsAt < next)
    ) {
      next = lesson.startsAt;
    }
  }
  return next;
}

/** Students by name, then groups by name: one list (redesign spec §8). */
export function rosterRows(data: RosterData, now: number): RosterRow[] {
  const students = [...data.students]
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ru'))
    .map((student): StudentRow => ({
      kind: 'student',
      id: student.id,
      name: student.displayName,
      student,
      balance: data.balances === null ? null : (data.balances.get(student.id) ?? 0),
      messenger: data.messengers === null ? null : data.messengers.has(student.id),
      next: nextLesson(
        data.lessons,
        (lesson) =>
          lesson.studentId === student.id ||
          lesson.participants.some((participant) => participant.studentId === student.id),
        now,
      ),
    }));
  const groups = [...data.groups]
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    .map((group): GroupRow => ({
      kind: 'group',
      id: group.id,
      name: group.name,
      group,
      next: nextLesson(data.lessons, (lesson) => lesson.groupId === group.id, now),
    }));
  return [...students, ...groups];
}

/** The student lost access or the group is in the archive: only «Отключённые» shows it. */
export function isOff(row: RosterRow): boolean {
  return row.kind === 'student'
    ? row.student.status === 'DEACTIVATED'
    : row.group.archivedAt !== null;
}

/** Whether the row is found by the chip. */
export function matchesFilter(row: RosterRow, filter: RosterFilter): boolean {
  switch (filter) {
    case 'all':
      return !isOff(row);
    case 'groups':
      return row.kind === 'group' && !isOff(row);
    case 'deactivated':
      return isOff(row);
  }
}

/** Whether the row is a student with the tag value; a group has no tags. */
function hasTagValue(row: RosterRow, valueId: string): boolean {
  return row.kind === 'student' && Object.values(row.student.tags).includes(valueId);
}

/** The rows of the chip whose name has the query; `valueId` — only the students with that tag value. */
export function filterRows(
  rows: readonly RosterRow[],
  filter: RosterFilter,
  query: string,
  valueId: string | null = null,
): RosterRow[] {
  const text = query.trim().toLocaleLowerCase('ru');
  return rows.filter(
    (row) =>
      matchesFilter(row, filter) &&
      row.name.toLocaleLowerCase('ru').includes(text) &&
      (valueId === null || hasTagValue(row, valueId)),
  );
}

/** When a lesson is, short for a row: «сегодня, 16:00», «завтра, 16:00», «вт, 23 окт., 17:00». */
export function lessonWhen(startsAt: string, now: number): string {
  return dayTime(startsAt, false, new Date(now));
}
