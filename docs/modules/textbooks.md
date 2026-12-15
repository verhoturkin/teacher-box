# textbooks

The teacher's textbooks, workbooks and other materials: one file each, shared with any number of
students and groups; PDF pages cut out for homework and rendered as pictures for boards; courses;
lesson plans and their bank; video links and transcripts. Depends on: `shared`, `identity::api`.
Schema `textbooks`. ADRs: [0033](../adr/0033-textbooks.md),
[0047](../adr/0047-video-links-and-transcripts.md),
[0071](../adr/0071-courses-lesson-plans-and-bank.md),
[0078](../adr/0078-teacher-pdf-viewer.md).

## Rules

- **Kinds:** `TEXTBOOK` «Учебник», `WORKBOOK` «Рабочая тетрадь», `AUDIO` «Аудио», `VIDEO` «Видео»,
  `OTHER` «Другое». Title 1–200; course — `courseId` of an existing course (404
  `textbooks.course-not-found`), `null` — none.
- **Courses** ([ADR-0071](../adr/0071-courses-lesson-plans-and-bank.md)): name 1–100
  (`textbooks.course-invalid`), unique ignoring case (409 `textbooks.course-exists`, `name_key =
  lower(name)`), a new one goes last (`position`); renamed with `version`. A student and a group
  have at most one current course (`student_courses`, `group_courses`): only for a current student /
  active group (404 `textbooks.student-not-found` / `textbooks.group-not-found`), `null` always
  clears it. Deleting a course clears the textbooks' course (a new version each), the students' and
  groups' links and the `COURSE` members, leaves its plans without a course, then publishes
  `CourseDeleted`.
- **Lesson plans:** title 1–200 (`textbooks.plan-title-invalid`), Markdown body ≤ 20 000
  (`textbooks.plan-body-too-long`), an existing course or none, saved with `version`. Textbooks —
  the rules of homework's bound textbooks: existing (404 `textbooks.textbook-not-found`), pages
  normalized by `PageRanges` (blank — whole), each once (`textbooks.plan-textbook-twice`), ≤ 20, in
  the teacher's order; a deleted textbook leaves its plans (its rows cascade). Videos — homework's
  shape: ≤ 5, `video.*` errors, `transcriptShown` off unless set.
- **Plan bank:** a **bank item** (`bank`, an original, never on a lesson, no `source_id`) or a
  **working plan** (a plan of one lesson; `source_id` — the bank item it came from or was saved as).
  `finish` («Готово»): a working plan without `source_id` saves its copy into the bank and takes it
  as `source_id`; any other plan is left as is. `bank` of a working plan: no original (never saved
  or deleted) — a new one, else the original's content (title, body, course, textbooks, videos) is
  replaced; a bank item — 409 `textbooks.plan-in-bank`. `use` of a bank item makes a working copy
  with `source_id` (transcripts carried), never adding to the bank; a working plan — 409
  `textbooks.plan-not-in-bank`; `lessonId` is only echoed — the link is `schedule`'s. Editing a bank
  item never changes its copies; deleting it keeps them (`source_id` → null). `uses` — the working
  plans with this `source_id`.
- **File** (`TextbookFiles`), one per textbook: png, jpeg, webp, gif, PDF, audio (mp3, wav, ogg,
  webm, m4a, aac, flac, wma, mka) and video (mp4, webm, mov, m4v, avi, mpg/mpeg, wmv, flv, mkv,
  3gp, ogv) — by the first bytes (shared containers use brand / codec bytes, extension and client
  content type); DOC (OLE) and DOCX (ZIP) — by the first bytes and the extension; nothing else (no
  SVG). Empty — `textbooks.file-empty`; no upper size limit. The served content type is the one
  found, never the client's. Stored in the `textbooks` namespace; replacing deletes the old file,
  deleting the textbook deletes its file.
- **Format** (`TextbookFormat`): `IMAGE` (one page), `PDF` (pages counted by PDFBox; broken or
  password-protected — `textbooks.pdf-unreadable`), `DOCUMENT` (pages — the teacher's number or
  none, kept when replaced by another document; no cut-outs, no pictures — `textbooks.not-paged`),
  `AUDIO`, `VIDEO` (no page count — `null`, no cover — 404 `textbooks.cover-not-found`, no
  cut-outs or page pictures — `textbooks.not-paged`).
- **Members:** students and groups like boards — new ones must be current students and active groups
  (`textbooks.student-not-found`, `textbooks.group-not-found`); existing ones stay when they leave.
  `COURSE` members («Ученики курса») — students whose current course it is and members of current
  groups with that course, counted on every request; the course must exist.
- **Access:** the teacher — every textbook; a student — one they are a member of directly, through a
  current group or through the current course of either; anyone else — 404. `ADMIN` — none.
- **Pages** (`api.PageRanges`): `1-3, 7` (commas, spaces, `-` / `–` / `—`); kept normalized,
  ≤ 500 pages, page ≤ 10 000 (`textbooks.pages-invalid`); past the end — `textbooks.pages-beyond`.
- **Page picture** (`PdfPages.picture`): PNG at 150 dpi, at most 2000 px wide (a turned page counts
  its turned width); an image textbook's page 1 is the file itself.
- **Cover:** a PDF — its first page at most 600 px wide (`PdfPages.cover`), a PNG in the namespace
  (`cover_key`), made on upload and file replace (the old one deleted), or on the first request if
  missing; an image — the file itself. Word, audio and video files have no cover (`hasCover` false,
  the feed shows the format icon): rendering DOC / DOCX or video thumbnails would need external
  tools.
- Downloads are always attachments with `nosniff`, `no-store` and byte-range support
  (`Accept-Ranges: bytes`, 206 / 416); page pictures `private, max-age=300`. No upload size limit:
  Spring multipart limits are `-1` and nginx sets `client_max_body_size 0` for
  `/api/teacher/textbooks`.

## Contract (`textbooks::api`)

- `Textbooks` (for `homework`): `find(id)`, `find(ids)` — `TextbookSummary` (kind, title,
  `courseId`, `courseName`, format, pages), deleted ones skipped; `content(id, pages)` —
  `TextbookContent`: a PDF cut to the pages (past the end skipped, named `<file> (с. 1-3).pdf`), any
  other file whole.
- `Courses` (`homework` checks `assignments.course_id`): `find(id)`, `find(ids)` → `CourseSummary
  (id, name)`, deleted skipped; `ofStudent(id)`, `ofGroup(id)` — the current course. Event
  `CourseDeleted(courseId)` — after the course and its own links are gone.
- `LessonPlans` (for `schedule`): `find(ids)` → `LessonPlanView (id, title, body, courseId, bank,
  textbooks [{id, title, kind, format, pages}], videos [{url, provider, videoId, startSeconds,
  title, transcript, transcriptShown}])`, deleted plans and textbooks skipped, every transcript
  included (the caller hides one unless `transcriptShown`); `checkLinkable(id)` — 404
  `textbooks.plan-not-found`, a bank item — 409 `textbooks.plan-in-bank`.
- **Videos** ([ADR-0047](../adr/0047-video-links-and-transcripts.md)): `VideoLink.parse(url)` →
  provider (`YOUTUBE`, `RUTUBE`, `VK`, `OTHER`), video ID, start; YouTube (`watch`, `youtu.be`,
  `shorts`, `embed`, `live`, `t=`), Rutube (32-hex ID), VK Video (`video-<oid>_<id>`,
  `video_ext.php`); any other http(s) link is `OTHER`; not http(s) — `video.link-invalid`.
  `VideoTranscripts` over the port `VideoCaptions`: `youtubeTracks(url)` and `youtube(url, track?)`
  — the suggested track when none is chosen (the author's in the spoken language, else the
  recognized one, else the first); cues merged into ~30-second paragraphs `[m:ss] text`, up to
  `MAX_TRANSCRIPT` (100 000 characters, then `truncated`). Errors (422): `video.not-youtube`,
  `video.captions-none`, `video.captions-failed`. Adapter `youtube/YoutubeCaptions` — the InnerTube
  player (client `ANDROID`), timed text as UTF-8 unless the answer names a charset; proxy
  `TEACHERBOX_HOMEWORK_YOUTUBE_PROXY` (live).

## Data

`textbooks` (kind, title, course_id, page_count, format, file_key, filename, content_type, size,
cover_key, version), `textbook_members` (`member_type` `STUDENT` / `GROUP` / `COURSE`,
`member_id`), `courses` (name, name_key, position, version), `student_courses`, `group_courses` (one
current course each, cascade with the course), `lesson_plans` (title, body, course_id, bank,
source_id — on delete set null, created_at, updated_at, version), `lesson_plan_textbooks` (plan_id,
textbook_id, position, pages), `lesson_plan_videos` (the columns of `assignment_videos`). All in the
full reset; files in the portal backup.

## REST

| Endpoint | Who |
|---|---|
| `GET /api/teacher/textbooks` (newest first; `courseId`, `courseName`), `POST` (multipart: `file`, `kind`, `title`, `courseId`, `pageCount`, `studentIds`, `groupIds`, `courseIds`) | teacher |
| `GET /api/teacher/textbooks/courses` (in order), `POST {name}` (201), `PUT /courses/{id} {name, version}`, `PUT /courses/order {ids}` (every course once, else 422 `textbooks.course-order-invalid`; no new version), `DELETE /courses/{id}` (204) | teacher |
| `PUT /api/teacher/textbooks/students/{studentId}/course`, `PUT …/groups/{groupId}/course` `{courseId \| null}` (204); `GET …/course-links` → `{students: [{studentId, courseId}], groups: [{groupId, courseId}]}` | teacher |
| `PUT /api/teacher/textbooks/{id}` (JSON with `version`, `courseId`, `courseIds`), `PUT /{id}/file` (multipart `file`, `version`), `DELETE /{id}` | teacher |
| `GET /api/teacher/textbooks/{id}/file`, `GET /{id}/pages/{n}` (picture), `GET /{id}/cover` | teacher |
| `GET /api/me/textbooks` (with `groupNames`, `courseName`, newest change first), `GET /api/me/textbooks/{id}/file`, `GET /api/me/textbooks/{id}/cover` (404 for others' textbooks and non-cover files) | student |
| `GET /api/teacher/textbooks/plans` (`?bank=true` — the bank with `uses`, else working plans; last changed first), `POST {title, body, courseId, bank, textbooks: [{textbookId, pages}], videos}` (201), `GET/PUT/DELETE …/plans/{id}` (`PUT` — whole content with `version`; `DELETE` 204), `POST …/{id}/finish`, `POST …/{id}/bank`, `POST …/{id}/use {lessonId}` → 201 `{lessonId, plan}` | teacher |
| `POST /api/teacher/textbooks/videos/captions` `{url}` → `{title, tracks: [{language, automatic}], suggested}`; `POST …/videos/transcript` `{url, language?, automatic?}` → `{title, language, automatic, transcript, truncated, otherTracks}` (nothing saved) | teacher |

## Frontend

`features/textbooks/` (pages in `index.ts`, types in `parts.ts`), labels in `textbooks-labels.ts`:

- `teacher/textbooks-feed.ts` (`TextbooksFeed`) — the textbooks tab of «Материалы»
  (`/teacher/materials?tab=textbooks`): cards with covers (or a tonal format icon for Word, audio
  and video) under «Поиск по названию» (case-insensitive, «Ничего не найдено»); a tap opens the
  item (PDFs in `/teacher/textbooks/:id`; audio and video in `MediaPlayerDialog`; pictures in a new
  tab and Word files saved via `shared/files/file-opener.ts`); «Учебник · course · PDF, 120 с.,
  PDF, 120 с., 4,2 МБ», members; «⋮» — «Скачать», «На доску» (PDF, image, audio and video),
  «Изменить», «Заменить файл» (a hidden file input opened within the menu click), «Удалить…».
  `textbook-dialog.ts` — file (on add only; title from the file name; auto-selects `AUDIO` or
  `VIDEO` via `detectMediaKind`, reverting to `TEXTBOOK` for non-media files), kind (`TEXTBOOK`,
  `WORKBOOK`, `AUDIO`, `VIDEO`, `OTHER`), title, course, pages of a Word file, members via the
  `identity/parts` member picker (members absent from the options stay visible and removable).
- `student/my-textbooks-page.ts` (`MyMaterialsPage` / `MyTextbooksFeed`) — «Материалы»
  (`/cabinet/materials?tab=textbooks`, old `/cabinet/textbooks` redirects): their items with group
  names, «Аудио» / «Видео» filter chips and search; audio and video open in `MediaPlayerDialog`,
  PDFs and pictures open in a new tab, Word files download.
- `media/media-player-dialog.ts` (`MediaPlayerDialog`, exported in `parts.ts`) — authenticated
  in-portal player used by `TextbooksFeed`, `MyTextbooksFeed`, `homework/ui/textbook-list.ts`,
  `textbooks/teacher/plan-textbooks.ts` and `schedule/ui/my-lesson-plan.ts`: native `<video
  controls playsinline>` for video, seekable M3 audio player for audio, playback speed
  (`0.75×`–`2×`), download button (`FileSaver`), and a fallback notice with download when the
  browser cannot decode the codec.
- `teacher/textbook-to-board-dialog.ts` (in `parts.ts`, also used by homework) — «На доску» (for
  PDF, image, audio and video; not Word): delegates to boards' `ToBoardDialog` in `pages` mode for
  PDFs/images (with a projected «Страницы» field for multi-page PDFs via `page-ranges.ts`, up to 30
  pages, and «Выбрать визуально» `PagePickerDialog`; frame «<title>, с. 2-4», or title for an
  image) or in `embed` mode (`EmbedMaterial` with `portalMediaEmbedUrl`,
  [ADR-0079](../adr/0079-board-embeds-and-media.md)) for audio and video.
- `teacher/bind-textbook-dialog.ts` and `teacher/plan-textbooks.ts` (in `parts.ts`) — attach
  textbooks and media to homework or lesson plans and manage bound rows: «Выбрать визуально»
  (`PagePickerDialog`) sits beside the pages input and on each multi-page PDF row in plans; a
  bound PDF title opens `/teacher/textbooks/:id?page=N` (first bound page) in a new tab, and an
  audio/video title opens `MediaPlayerDialog` in place.
- `viewer/` — in-portal teacher PDF viewer ([ADR-0078](../adr/0078-teacher-pdf-viewer.md)):
  - `pdf-loader.ts` lazy-loads `pdfjs-dist` (blocked in initial chunks by ESLint and
    `scripts/initial-imports.mjs`), serves worker/cmaps/fonts from `pdfjs-assets/`, disables Wasm
    (`useWasm: false`), and accepts `PDF_IMPORTS` (`@testing/pdf-fake` in Vitest).
  - `pdf-viewer-page.ts` (`/teacher/textbooks/:id`, optional `?page=N`): continuous vertical
    scroll, HiDPI canvas + selectable `TextLayer`, zoom (`0.5`–`3`, step `0.25`, buttons,
    `Ctrl+wheel`, `Ctrl`+`+`/`-`/`0`, fit width), `Ctrl+F` search (`pdf-search.ts`), collapsible
    thumbnail rail and page-grid mode (`pdf-thumbnails.ts`), checkbox + `Shift`-click page
    selection (`pdf-selection.ts`) with floating bar («Выбрано: с. …», «На доску», «Создать
    задание» → `/teacher/homework/new?textbook=&pages=`, «Сбросить»), and «Текст / Фрагмент» mode
    (`pdf-crop-overlay.ts`, `pdf-crop.ts`) rendering a rectangular area to PNG for `ToBoardDialog`
    or clipboard (`ClipboardItem`).
  - `page-picker-dialog.ts` (`PagePickerDialog`, in `parts.ts`): reusable thumbnail grid over
    `PdfLoader`, `Shift`-click range selection, `maxPages`, returns normalized `PageRanges` or `''`.
