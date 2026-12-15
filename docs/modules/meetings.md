# meetings

Video calls of students and groups: built-in LiveKit rooms and external call links. Depends on:
`shared`, `identity::api`. Schema `meetings`. ADRs: [0012](../adr/0012-meetings-and-boards.md),
[0030](../adr/0030-livekit-calls.md), [0060](../adr/0060-livekit-without-server-sdk.md).

## Rules

- One external link per student and per group (owner id), any http(s) address; a lesson's own link
  wins over it.
- **Built-in calls** ([ADR-0030](../adr/0030-livekit-calls.md)): port `CallServer`, adapter
  `livekit/LiveKitCallServer` without the LiveKit SDK
  ([ADR-0060](../adr/0060-livekit-without-server-sdk.md)) — tokens are HS256 JWTs signed with Nimbus
  (`video` grant, TTL 10 min, LiveKit refreshes them); the room service is Twirp with JSON through
  `OutboundHttp` (a token per call: `roomList`, or `roomAdmin` + `room`): `ListRooms` /
  `ListParticipants` for rooms `tb-<ownerId>`, `RemoveParticipant` (404 — already left). Tests
  compare tokens and requests with fixtures captured from the SDK (`sdk-fixtures.json`). On only
  with `TEACHERBOX_MEETINGS_LIVEKIT_API_KEY/SECRET` (secret ≥ 32 chars, else startup fails); the
  backend calls `TEACHERBOX_MEETINGS_LIVEKIT_API_URL`, browsers always `<portal>/livekit`.
  `LiveKitIntegrationCheck` on the admin integrations page.
- **Joining** (`CallService.join`): the teacher — the room of any current student or active group
  (as `roomAdmin`); a student — their own room and their active groups'; anything else 404
  `meetings.room-not-found` (no hint a room exists); calls off — 422 `meetings.calls-disabled`.
  Identity = user id, name = display name; title — the student / group for the teacher, the group or
  «Урок» for a student.
- **Links:** `MeetingRooms.links` and `/api/me/meetings/rooms` give the external link or, with calls
  on and the portal address set, `Portal.link("/call/<ownerId>")` for a current student / active
  group — lessons, reminders, ICS, the bot and «Отправить» (`MeetingLinkShared`) use it as is.
  `CallAccess` removes from occupied rooms a deactivated student (`StudentDeactivated`), students
  removed from a group (`GroupChanged.removedIds`) and everyone of an archived group
  (`GroupArchived`); a failure is logged, not retried.
- «Начать урок» (teacher) opens a Telemost link as `telemost://…` in the app (default on Windows,
  device setting) with «Открыть в браузере» in its split-button menu; students get a plain link.

## Contract (`meetings::api`)

Facade `MeetingRooms.links(ownerIds)` (read-only, for `schedule`); events `MeetingLinkShared`,
`CallSummoned`. Consumes `StudentDeactivated`, `GroupChanged`, `GroupArchived`.

**Notices** ([ADR-0061](../adr/0061-modules-write-their-notifications.md)): `MeetingNotices`
listens synchronously and publishes `NoticeRequested` per recipient (`MeetingNoticeTexts`):

- `MeetingLinkShared` → kind `MEETING_LINK`, link `/cabinet/schedule`, the room as `joinUrl` (the
  «Подключиться» button; the text carries no address).
- `CallSummoned` (published by `CallService.summon` inside a `TransactionTemplate`; the media server
  is asked outside it) → kind `CALL_SUMMONED` (topic `REMINDERS`) — «Урок начался» / «Учитель ждёт
  вас в звонке[ группы «…»].», link `/call/<ownerId>`, the absolute call address as `joinUrl` when
  the portal address is set.

## Data, REST, bot

`rooms`.

- `/api/teacher/meetings/rooms/**` (list, `PUT` a link, delete, share), `/api/me/meetings/rooms`.
- `POST /api/meetings/calls/{ownerId}/token` → `{token, room, title}` (teacher and students;
  administrator 403).
- `GET /api/teacher/meetings/calls` → `{status: OK | UNREACHABLE | OFF, rooms: [{ownerId,
  ownerType, name, members, waiting, teacherPresent, externalLink}]}` (current students by name,
  then active groups; one `ListRooms` + `ListParticipants` per room — not `num_participants`, which
  LiveKit updates seconds late; outside transactions). `GET /api/me/meetings/calls` — the student's
  own room and active groups with `teacherPresent`.
- Moderation, teacher only (204; calls off or the media server down → 422 `meetings.calls-disabled`
  / `meetings.call-server-unreachable`): `POST
  /api/teacher/meetings/calls/{ownerId}/participants/{userId}/mute` — `GetParticipant`, then
  `MutePublishedTrack` of each open microphone (only the participant can unmute); `DELETE
  …/participants/{userId}` — `RemoveParticipant` (they may rejoin); a user not in the room is no
  error.
- `POST /api/teacher/meetings/calls/{ownerId}/summon` → `{recipients}`: current students of the room
  not in the call get `CallSummoned`; each at most once per 3 min (`SUMMON_PAUSE`, in memory). 422:
  `meetings.room-external` (presence unknown), `meetings.everyone-in-call`,
  `meetings.summoned-recently`, calls off / server down as above; unknown, former or archived owner
  — 404.
- Bot action: join the lesson (`JoinLessonChatAction`).

## Frontend

`features/meetings/`, embedded via `parts.ts`:

- `call/` — built-in calls: `call-engine.ts` (contract; `CALL_ENGINE` lazily imports
  `livekit-engine.ts`, the only file importing `livekit-client`, ESLint), `call-session.ts` (root:
  phase, participants, devices; leaves on sign-out, asks before the page closes), `call-devices.ts`
  (preview, list, choice in `localStorage`), components `call-host` (in `app.ts`), `call-prejoin`,
  `call-window`, `call-tile`, `call-controls`, `call-self` (own camera of a one-to-one call),
  `call-layout.ts`, `call-corner.ts` (moving between corners, remembered).
- `call-controls` settings menu: the teacher's «Доска ученика» (opens
  `/teacher/materials?tab=boards&q=<name>` in a new tab; no `boards` import), devices, sound
  processing, «Сведения о связи» (`call-stats-dialog.ts`, `readStats` / `statsSections`).
- `call-chat` — text over the LiveKit data channel, topic `tb-chat`, ≤ 1000 characters, kept in
  `CallSession` only during the call, never stored.
- `call-pip.ts` — Document Picture-in-Picture, feature-detected (`CallSession.pip`): the
  `call-window` node moves to the floating window and back, title «<call> — <portal name>»; the only
  floating mode — elsewhere the call stays full. Starting local screen sharing opens PiP
  automatically (via `tryOpenPip`, falling back to a one-click «Свернуть в миниатюру» notice if
  browser user activation expired after `getDisplayMedia`); inside PiP during own screen sharing,
  `stageLayout` hides the local screen so participants' cameras stay visible alongside a compact
  «Вы показываете экран» bar with a stop-sharing button.
- `index.ts` exports `CallHost` (root `@defer`) and `CALL_ROUTES` (`/call/:ownerId`,
  `openCallGuard`) — never import them from `parts.ts` in the root: it pulls the help articles into
  the first load. A student joins from the lesson.
- `rooms/room-panel.ts` — «Видеовстреча» on the Profile tab of a student's or group's card (saved at
  once); `settings/meetings-settings-panel.ts` — the «Звонки» block of Settings «Занятия»
  (`/teacher/settings/lessons`); `ui/` — the start-lesson split button; `telemost.ts`.

**Sound:** echo cancellation, noise suppression and automatic gain are on by default, switched in
the settings menu (`AudioProcessing`, `localStorage` `tb-call-audio`; a working microphone restarts
with them); Chrome's voice isolation is always off (it chops the voice on slow computers). «Сведения
о связи» shows protocol and path (UDP / TCP, direct / NAT / TURN), round trip, received loss, jitter
and concealment, sent loss at the server, why sent video is limited. Causes of stuttering and checks
for administrators — `docs/operations.md`, «Если звук заикается».
