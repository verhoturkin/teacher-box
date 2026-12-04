/**
 * Parts of the homework feature that other features embed: widgets, data access and its types.
 * Pages are loaded lazily through index.ts; keeping them apart keeps them out of other features' bundles.
 */
export { HomeworkApi } from './data-access/homework-api';
export { assignmentProgress } from './homework-labels';
export { HomeworkBankFeed } from './teacher/homework-bank-feed';
export type {
  AssignmentSummary,
  HomeworkSettings,
  HomeworkSummary,
  MyHomeworkSummary,
  ReviewQueueItem,
} from './data-access/homework.models';
export { MyDeadlinesWidget } from './home/my-deadlines-widget';
export { StudentReviewChip } from './teacher/student-review-chip';
export { StudentTasksTab } from './teacher/student-tasks-tab';
export { PeriodTasksCard } from './teacher/period-tasks-card';
export { TextbookList, boundTextbookFilename } from './ui/textbook-list';
