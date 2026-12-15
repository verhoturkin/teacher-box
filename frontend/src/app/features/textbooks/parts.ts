/**
 * Parts of the textbooks feature that other features embed: the API, types and labels for homework.
 * Pages are in index.ts.
 */
export { TextbooksApi, textbookPageUrl } from './data-access/textbooks-api';
export { MAX_BOARD_PAGES, MAX_BOUND_PAGES, firstPage, parsePages } from './page-ranges';
export {
  isMediaFormat,
  type MyTextbook,
  type Textbook,
  type TextbookFormat,
  type TextbookKind,
  type PickedTextbook,
} from './data-access/textbooks.models';
export { BindTextbookDialog } from './teacher/bind-textbook-dialog';
export { TEXTBOOK_KIND_ICONS, TEXTBOOK_KIND_LABELS } from './textbooks-labels';
export { TextbooksFeed, type CourseFilter, type TextbooksFilter } from './teacher/textbooks-feed';
export { LessonPlansFeed } from './teacher/lesson-plans-feed';
export { LessonPlansApi } from './data-access/lesson-plans-api';
export type {
  LessonPlan,
  LessonPlanSummary,
  PlanTextbook,
  UsedPlan,
} from './data-access/lesson-plans.models';
export { CoursesApi } from './data-access/courses-api';
export type { Course, CourseLinks } from './data-access/courses.models';
export { countByCourse, courseOptions, type CourseOption } from './course-options';
export { CourseList } from './teacher/course-list';
export { CourseField } from './teacher/course-field';
export { MyTextbooksFeed } from './student/my-textbooks-feed';
export { TextbookToBoardDialog } from './teacher/textbook-to-board-dialog';
export type { BoardTextbook } from './teacher/textbook-to-board-dialog';
export { PagePickerDialog } from './viewer/page-picker-dialog';
export { MediaPlayerDialog, type MediaFormat, type MediaItem } from './media/media-player-dialog';
export { VideosApi } from './data-access/videos-api';
export type {
  CaptionTrack,
  CaptionTracks,
  Video,
  VideoInput,
  VideoProvider,
  VideoTranscript,
} from './data-access/videos.models';
export { VideoList, videoName } from './videos/video-list';
export {
  MAX_VIDEOS,
  VideoSection,
  videoDraft,
  videoInputs,
  type VideoDraft,
} from './videos/video-section';
