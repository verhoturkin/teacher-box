# boards

Boards of the portal: our own Excalidraw boards and external boards by link, bound to any number of
students and groups. Depends on: `shared`, `identity::api`. Schema `boards`. ADRs:
[0028](../adr/0028-excalidraw-boards.md), [0029](../adr/0029-live-boards.md) (real time),
[0064](../adr/0064-board-deletion-retention.md) (tombstones),
[0079](../adr/0079-board-embeds-and-media.md) (links and embeds).

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Rules** (kinds, members, scenes, copies, live editing; start here), **Contract, data, REST**,
**Frontend**.

## Rules

- **Kinds:** `EXCALIDRAW` — scene, images and copies live in the portal; `LINK` — an external board
  (Холст or any other http(s) board): a title and a link. The kind never changes.
- **Members:** any number of students and groups (`board_members`), individual and group grants kept
  apart (group membership stays dynamic). New members must be current students and active groups;
  members the board already has stay when they leave.
- **Access** (`BoardService.requireAccess`): the teacher — every board; a student — a board they are
  a member of directly or through a current group (always edit); anyone else — 404. `ADMIN` — none.
- **Scene save:** `PUT /api/boards/{id}/scene` merges per element id (`SceneElements.merge`: a
  higher `version` wins, same version — the lower `versionNonce`, like Excalidraw's
  `reconcileElements`). Only `viewBackgroundColor`, `gridSize`, `gridStep`, `gridModeEnabled` of
  `appState` are kept. The scene row is locked (`for update`); `scene_version` grows only when
  something changed. Elements ≤ 5 M chars (`boards.scene-too-large`). Open, save and poll responses
  carry `sceneChars` (element JSON length in UTF-16); save also returns `rejectedElementIds`, which
  the editor removes before reconciling (with known elements absent after compaction), keeping new
  local edits. At 4 M chars the teacher sees a persistent hint to back up and start a new board.
- **Tombstones** ([ADR-0064](../adr/0064-board-deletion-retention.md)): deleted elements stay for 30
  days after the server first observes the deletion (client timestamps ignored). `SceneRetention`
  prunes older ones before merging a save and in every nightly run (unchanged boards too); it reads
  the deletion records of the elements at hand only (stored and incoming, 500 ids per query). The
  nightly run takes one transaction per board and keeps the scene version (no `SceneSaved`, no extra
  daily copy); it collects the images the pruned tombstones held. `board_deleted_elements` keeps
  identities and versions until the board is deleted, so a higher-version edit from a long-offline
  client cannot resurrect a retired element. Undo before retirement clears its record; a later
  deletion starts a new period. An explicit restore can revive a retired identity with a version
  above its last deletion.
- **Polling:** `GET /api/boards/{id}/scene?since=<version>` → 204 while unchanged. An external board
  has no scene → 409 `boards.no-scene`.
- **Live channel** ([ADR-0029](../adr/0029-live-boards.md)): `POST /api/boards/{id}/live` →
  `{ticket}` (after `requireAccess`, Excalidraw only; one-time, 1 min, a hash in memory —
  `LiveTickets`), then a WebSocket to `/api/public/boards/live?ticket=` (missing, used or expired →
  403). `live/LiveRooms` keeps each board's editors in memory (one instance): a peer has an id, the
  user's name and the smallest free colour index; `welcome` / `joined` / `left`; relays `pointer`
  (x, y, tool, button — checked) and `elements` (checked by `SceneElements.valid`, retired
  identities dropped) to the others; answers `ping` with `pong`; sends `saved` with the version
  after a save or a restored copy (`SceneSaved`, after commit). Nothing is stored. Access is
  rechecked (`BoardService.mayAccess`) when the board changes or is deleted (`BoardAccessChanged`),
  a group changes or is archived; a deactivated student's channels close with 1008. Messages ≤ 1 M
  characters; a slow receiver loses old messages (save and poll still deliver the scene).
- **Images:** `PUT|GET /api/boards/{id}/files/{fileId}` — raw body, png / jpeg / webp / gif checked
  by magic bytes (no SVG), ≤ 20 MB; stored once per `fileId` in the `boards` namespace (keys in
  `board_files`; a namespace has no sub-folders); served `private, max-age=1y, immutable`,
  `nosniff`. An image stays while the scene or any copy refers to it (tombstones included);
  unreferenced images older than a day are deleted after a copy is made or deleted.
- **Preview:** the editor exports a PNG (`exportToBlob`, longer side 800 px, on the board's
  background) and puts it with `PUT /api/boards/{id}/preview` (`requireAccess`; raw `image/png` by
  magic bytes, ≤ 5 MB — `boards.file-type-not-allowed`, `boards.file-too-large`; an external
  board — 409 `boards.no-scene`); `DELETE /api/boards/{id}/preview` clears an emptied board
  (`requireAccess`, idempotent). One file per board (`board_previews`: key, size, `updated_at`),
  replaced and deleted with the board. `GET /api/boards/{id}/preview` — `requireAccess`, none yet —
  404 `boards.preview-not-found`, `private, max-age=60`, `nosniff`. Board DTOs carry
  `previewUpdatedAt` (null until the first) — the feed uses it as the cache key `?v=`.
- **Copies:** `DAILY` by `BoardBackupJob` (`TEACHERBOX_BOARDS_BACKUP_CRON`, default `0 0 3 * * *`,
  instance time zone) for every scene whose version is above its last daily copy; the newest
  `TEACHERBOX_BOARDS_BACKUP_KEEP` (7) stay. `MANUAL` — the teacher's, ≤ 20 per board. Restore saves
  the current scene as a `MANUAL` copy first, then puts the copy back with versions above the
  current ones and tombstones for the rest (`SceneElements.restored`), so open editors take it on
  the next poll. Deleting a board deletes its scene, copies and images.
- **Portal backup** (`platform`, `BoardsBackupExclusions`): only the current scene of each board —
  `board_backups` and images no scene refers to (`BoardBackupService.filesOutsideScenes`) stay out;
  their `board_files` rows go at the next garbage collection. The full reset clears every table and
  the platform deletes the files.

## Contract, data, REST

No `api` package. Tables `boards`, `board_members`, `board_scenes`, `board_files`,
`board_previews`, `board_backups`, `board_deleted_elements`, `board_libraries` (each user's
Excalidraw library, items JSON up to 2 000 000 characters; `boards.library-invalid`,
`boards.library-too-large`).

| Endpoint | Who |
|---|---|
| `GET /api/teacher/boards?studentId=|groupId=` (`studentId` may repeat: boards of any of the students, with their groups'), `POST`, `PUT /{id}` (with `version`), `DELETE /{id}` | teacher |
| `GET|POST /api/teacher/boards/{id}/backups`, `POST …/{backupId}/restore`, `DELETE …/{backupId}` | teacher |
| `GET /api/boards/{id}`, `GET|PUT|DELETE /api/boards/{id}/preview` (PNG body / clear), `PUT|GET /api/boards/{id}/scene`, `PUT|GET /api/boards/{id}/files/{fileId}`, `POST /api/boards/{id}/live` | teacher, member student |
| WebSocket `/api/public/boards/live?ticket=` | holder of a ticket |
| `GET|PUT /api/boards/library` — the current user's library (items with `id` and `elements`) | teacher, student |
| `GET /api/me/boards` (kind, `groupNames`, `updatedAt`, newest first) | student |

Bot action «Мои доски» (`MyBoardsChatAction`): an Excalidraw board →
`Portal.link("/cabinet/boards/<id>")` (skipped without a portal address), an external one → its URL.

## Frontend

`features/boards/` (pages in `index.ts`, widgets in `parts.ts`). Tests use
`@testing/excalidraw-fake` (`fakeExcalidraw`, `fakeScene`, `anElement`), never React.

- `teacher/boards-feed.ts` (`BoardsFeed`) — the boards tab of «Материалы»
  (`/teacher/materials?tab=boards`): cards with previews, search by title or member; URL filter
  `?student=` (includes their groups' boards) / `?group=` shown as «Доски ученика: …» with «Все
  доски», a new board starts with that member; «⋮» — «Резервные копии» (Excalidraw only),
  «Изменить», «Удалить…». `board-dialog.ts` — kind (on create only), title, link, members via the
  `identity/parts` member picker (members absent from the options stay visible and removable).
  `board-backups-dialog.ts` — «Сделать копию», restore / delete with a confirmation step inside.
- `student/my-boards-page.ts` — «Мои доски» (`/cabinet/boards`); `my-board-links.ts` — boards of the
  nearest lesson as chips on the home page (group lesson — the group's, own lesson — all);
  `my-board-button.ts` (`tb-my-board-button`, «Перейти на доску» of a task) — shown only when the
  board is in `GET /api/me/boards`. `manage/` `BoardLinks` — the boards of a lesson.
- `editor/` — the Excalidraw island ([ADR-0028](../adr/0028-excalidraw-boards.md)):
  `excalidraw-island.ts` (the only file importing React and Excalidraw), `excalidraw-loader.ts` (its
  only dynamic `import()`, `excalidraw.css`, fonts at `excalidraw-assets/`; `self-hosted-fonts.ts`
  drops Excalidraw's CDN), `excalidraw-host.ts` (React root, unmounted with its owner),
  `board-canvas.ts` (`tb-board-canvas`: inputs `scene`, `theme`, `menu`, `settings`, `wheel`, `pan`,
  `library`, `loadMedia`; outputs `sceneChange`, `ready`; no file load / save, no Excalidraw theme
  switch). In the `zoom` wheel mode a plain wheel is handed to Excalidraw as Ctrl + wheel; Ctrl, ⌘
  and Shift keep their meaning. In the `right` pan mode, dragging the canvas with the right mouse
  button past 5 px pans `scrollX`/`scrollY` scaled by `zoom` and suppresses `contextmenu`, while a
  plain right-click still opens Excalidraw's context menu. `excalidraw-data.ts` — guards for server
  JSON, shared appState, data
  URLs, `isSyncable`, and `isSafeHttpUrl` link sanitization. `board-embeds.ts` + custom
  `renderEmbeddable` in `excalidraw-island.ts` ([ADR-0079](../adr/0079-board-embeds-and-media.md)):
  `onLinkOpen` allows only `http(s)` links (`isSafeHttpUrl`), and `validateEmbeddable` restricts
  embeds to already-allowed CSP video hosts (`youtube-nocookie.com`, `rutube.ru`, `vkvideo.ru` via
  `@shared/media/video-embed`) rendered as `iframe` and canonical portal media paths
  (`/media/textbooks/<uuid>?kind=audio|video`) loaded via `BoardsApi.mediaFile` by viewer role
  (`/api/teacher/textbooks/{id}/file` or `/api/me/textbooks/{id}/file`) into `<video controls
  playsinline>` or `<audio controls>` with clear localized error fallbacks (403/404/retry).
  `frame-tool.ts` — our frame button beside the shapes (Excalidraw 0.18 keeps the frame in «More
  tools» and has no toolbar prop; the island portals a copy of its shape button before the «More
  tools» divider, desktop and compact toolbar alike).
- `board-page.ts` — `/teacher/boards/:id`, `/cabinet/boards/:id` outside the shell (full screen,
  `canLeaveGuard`): bar with back, title, save status «Сохранено» / «Сохранение…» / «Нет связи —
  повторим»; menu «Вернуться к доскам» (+ the teacher's «Резервные копии»), Excalidraw's items, then
  «Тема» (the portal's `ThemeMode`), «Сетка» (`gridModeEnabled`, shared), «Колесо мыши» («Масштаб» /
  «Прокрутка (тачпад)», `tb.board.wheel`), «Перемещение доски» («Средняя кнопка» / «Правая кнопка»,
  `tb.board.pan`); `ru-RU`; passes role-aware `loadMedia` to `BoardCanvas`
  and listens on `BroadcastChannel` (`tb.board-insert`) for live inserts from other open tabs.
  An external board shows only its link. «Назад» goes back in history when opened from a portal page
  (`Router.currentNavigation().previousNavigation`), else to the list.
- `board-sync.ts` — saves changed elements 1 s after the last change (and on leaving, on a hidden
  tab), applies the merged answer with `reconcileElements` (`captureUpdate: NEVER`), polls
  `?since=` every 5 s while visible and idle (30 s with the live channel), retries a failed save
  every 5 s, uploads new images once and fetches missing ones six at a time. The opened drawing's
  images are fetched on `attach` from the page's scene (Excalidraw hands out its API before it loads
  `initialData`). Shapes too small to see never leave the editor (Excalidraw drops them without a
  tombstone). Live: sends local changes 100 ms after a change (each version once), merges others'
  elements without saving them, polls when `saved` brings a newer version.
- **Preview** (`BoardServer.preview`, any participant's editor): exported 5 s after a save that
  changed elements and after opening (`PREVIEW_DELAY_MS`), and at once on leaving (`flush`);
  none for an empty board or while an image is loading. In-app exit waits for the scene and the
  preview, repeating when edits arrive meanwhile; live edits, background-only changes and new
  images invalidate it; an empty scene clears it; a failed export or upload keeps the old
  image, retries later and never blocks leaving a saved scene. Closing the browser cannot
  guarantee completion. Returning to Materials reloads metadata.
- `board-live.ts` (`BoardLive`): ticket, socket (`LIVE_SOCKET`, a fake in tests), `peers` with
  cursors, cursor out at most every 50 ms, `ping` every 30 s, reconnects after 1, 2, 5, 10, 30 s
  (not after 1008). `board-presence.ts` — peers as Excalidraw collaborators (name, colour by the
  server's number, cursor).
- **Library:** `useHandleLibrary` with a `BoardLibrary` adapter (`GET|PUT /api/boards/library`);
  library URLs (`#addLibrary`) are refused and «Просмотреть библиотеки» hidden — outside the CSP; a
  `.excalidrawlib` file opens via «Открыть».
- `editor/excalidraw-theme.scss`, first in the `excalidraw` style bundle: the Cyrillic range of
  Excalidraw's `Assistant` font comes from system sans-serif; its UI variables come from the
  portal's `--p-md-*` roles in both themes; the canvas background stays the board's.
- `to-board/` — «На доску» (assignment, review, textbooks, PDF viewer): a `form` `tb-dialog` with a
  board select (search by title) and «Текстом» (default) / «Картинкой», one action «Перенести»
  (textbook pages, PNG snippets and audio/video embeds have no mode choice). `[students]` — only the
  boards of the assignment's students (one `GET …?studentId=`; none — «У учеников задания досок
  нет»), `null` — every board. For an Excalidraw board `BoardInsert.deliver` first tries to reach an
  already open `BoardPage` tab over `BroadcastChannel` (`tb.board-insert`,
  `ping`→`pong`→`insert`→`ack`, addressing only the first responding tab); on ack the dialog closes
  with a snackbar and no new tab opens. Otherwise `BoardInsert.put` hands the material over in
  `localStorage` (2 min) and opens a new tab (`editor/material-insert.ts` adds it to the scene);
  an external board gets it via the clipboard (`board-clipboard.ts`). Textbook pages
  (`PagesMaterial`: frame name and `/api/…` picture addresses; only Excalidraw boards) — fetched by
  `BoardsApi.picture`, in a row (150 dpi at half size, 24 px apart, tops aligned) in a frame with
  40 px padding named after the textbook and pages, 80 px right of everything (empty board — view
  centre), then `scrollToContent`. A PNG snippet (`SnippetMaterial`: title and PNG `Blob`) —
  uploaded via `PUT /api/boards/{id}/files/{fileId}` and handed off as `PictureMaterial` (never
  base64 in `localStorage`), placed beside existing elements or at the view centre and scrolled to;
  an external board gets the PNG via `ClipboardItem`. An audio/video embed (`EmbedMaterial`:
  `/media/textbooks/<id>?kind=audio|video` and `mediaKind`) — placed as an `embeddable` element
  (560×315 for video, 420×120 for audio) beside existing content or centred on an empty board and
  scrolled to; an external board gets the full `origin`-resolved link via `BoardClipboard.copyLink`.
  A written assignment (`AssignmentMaterial`) — the same row in a frame «<title> · <date>», the
  task first (a text element or the picture of its formatted text), then the pictures; an external
  board gets the text only. Every inserted `image` element (textbook pages, assignment pictures,
  picture-mode tasks and PNG snippets) is created with `locked: true` so the eraser leaves it
  intact while the enclosing `frame`, `text` and `embeddable` elements stay unlocked. `placed`
  reports the board (the assignment remembers it).
