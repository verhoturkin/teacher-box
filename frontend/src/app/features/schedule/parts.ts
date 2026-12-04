/**
 * Parts of the schedule feature that other features embed: widgets, the Google Calendar and calendar feed panels, data access and its types.
 * Pages are loaded lazily through index.ts; keeping them apart keeps them out of other features' bundles.
 */
export { ScheduleApi } from './data-access/schedule-api';
export { LessonMarkUndo } from './data-access/lesson-mark-undo';
export {
  STATUS_LABELS,
  formatLessonStart,
  fromParent,
  lessonWith,
  requestKindLabel,
} from './schedule-labels';
export type {
  ChangeRequest,
  LessonRules,
  MyScheduleSummary,
  ScheduleSummary,
  ScheduledLesson,
} from './data-access/schedule.models';
export { NextLessonWidget } from './home/next-lesson-widget';
export { injectLessonClock } from './home/lesson-clock';
export { LessonTimeTile } from './ui/lesson-time-tile';
export type { LessonTime } from './home/lesson-clock';
export { LessonDialog } from './teacher/lesson-dialog';
export { AttendanceDialog } from './teacher/attendance-dialog';
export { StudentNextLessonChip } from './teacher/student-next-lesson-chip';
export { StudentLessonsTab } from './teacher/student-lessons-tab';
export { PeriodLessonsCard } from './teacher/period-lessons-card';
export { GoogleCalendarPanel } from './teacher/google-calendar-panel';
export { CalendarFeedPanel } from './ui/calendar-feed-panel';
