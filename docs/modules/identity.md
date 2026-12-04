# identity

Auth of the teacher, students, their parents and admin; student groups and tags. Depends on:
`shared`. Schema `identity`. ADRs: [0003](../adr/0003-authentication.md) auth,
[0010](../adr/0010-administrator-and-diagnostics.md) admin,
[0011](../adr/0011-groups-and-group-lessons.md) groups, [0055](../adr/0055-student-tags.md) tags,
[0069](../adr/0069-guardians.md) parents.

**Outline** — read only the section you need (`grep -n '^##'`, then Read with offset/limit):
**Rules** (accounts, roles, invites, passwords, groups, tags; start here), **Contract**, **Data**,
**REST**, **Frontend**.

## Rules

- **Teacher** — exactly one, created on first start from `TEACHERBOX_IDENTITY_TEACHER_*`; an
  auto-generated password must be changed at first login. **Admin** — exists only while
  `TEACHERBOX_IDENTITY_ADMIN_PASSWORD` is set; not created if a student holds the login; sees no
  student data.
- **Student** — created by the teacher (`INVITED`), gets a one-time invite link (TTL
  `TEACHERBOX_IDENTITY_INVITE_TTL`), sets login and password → `ACTIVE`. Deactivation revokes all
  refresh tokens and removes the student from all groups; reactivation restores access.
- **Parent** (guardian, [ADR-0069](../adr/0069-guardians.md)) — role `GUARDIAN`, the student's
  lifecycle. The teacher creates one from the student card (name → `INVITED` + `ACTIVATION` invite)
  or links an existing parent (a sibling's) without an invite; a deactivated parent is reactivated
  by a new link. A student has at most two parents (`guardian.limit`, `GuardianAdminService`), a
  parent any number of children (`guardianships`). Unlinking the last child deactivates the parent
  and revokes their unused invites and refresh tokens. A student's deactivation keeps the link but
  hides the child: a child is current while `INVITED` or `ACTIVE`. A parent without a current child
  is refused at login (401 `identity.guardian-no-students`), refresh and the invite page (422).
  Accepting a parent's invite publishes no `StudentActivated`. Every guardian endpoint is guarded by
  `shared.security.GuardianAccess` (`GuardianAccessService`): 403 `access.denied` for anyone but a
  guardian, 404 `student.not-found` for a child who is not their current one.
- **Passwords** — `DelegatingPasswordEncoder` (bcrypt), min length 8. Access token — JWT HS256,
  15 min. Refresh token — random, only its hash stored, HttpOnly cookie, rotated on use. Brute force
  — per-account lock after `MAX_FAILED_LOGINS` for `LOCK_DURATION`, plus the auth rate limit
  (`TEACHERBOX_SECURITY_AUTH_RATE_LIMIT_*`).
- **Own name and photo** — a student may set `own_name` (shown to the student: `/api/me`, the
  session user); the teacher keeps seeing the profile name (`StudentView.displayName`, facades, JWT
  `name`). The teacher and students may set a photo (PNG / JPEG / WebP ≤ 1 MB by magic bytes; the
  browser crops it to a 256 px square JPEG), shown to both; the administrator has none
  (`account.no-photo`). Files live in the `identity` namespace, served at
  `/api/public/avatars/{storage key}` — the key is the secret part, a new photo gets a new key
  (immutable cache), the old file is deleted. Other modules get the address as
  `StudentSummary.avatar`.
- **Groups** — name, members, archive; a student may be in several groups. Group prices live in
  `billing`, lessons in `schedule`.
- **Default topic** — a student (`users.default_topic`) and a group (`student_groups.default_topic`)
  may have one up to 500 characters (`StudentView` / `GroupView`); the lesson dialog fills it in for
  a new lesson. No event.
- **Colour** — a student and a group may have a colour of `domain.LabelColor` (`RED`, `ORANGE`,
  `AMBER`, `YELLOW`, `LIME`, `GREEN`, `TEAL`, `CYAN`, `BLUE`, `INDIGO`, `VIOLET`, `PURPLE`, `PINK`,
  `BROWN`; null — none), in create /
  update and `StudentView` / `GroupView`. Only the teacher's interface paints it (looked up by id —
  other modules' DTOs don't carry it). No event.
- **Language** ([ADR-0036](../adr/0036-server-texts-in-the-users-language.md)) — `users.language`
  (`ru` by default), saved by the browser (`PUT /api/me/language`, open to the administrator too);
  in `/api/me` and the session user. Other modules write notices, bot messages and calendars in it
  (`UserDirectory.language`).
- **Tags** ([ADR-0055](../adr/0055-student-tags.md)) — `domain.Tag`: name (1–60, unique ignoring
  case), «Учитывать в ИИ» (`useInAi`), `kind` `LIST` (1–50 ordered values, labels 1–40, unique
  within the tag) or `TEXT` (a student gets free text of 1–120 characters); at most 30 tags in the
  teacher's order. A student has at most one value per tag (`student_tags`, exactly one of
  `value_id` / `text`). Changing a tag (optimistic locking) keeps values sent with an `id`, adds
  those without and removes the rest — a removed value is cleared from its students
  (`clearedStudents`); deleting a tag clears it from everyone. The kind of a tag set on any student
  cannot change (409 `tag.kind-used`). Tags are teacher-only: never in `/api/me`, admin answers,
  bots or `identity::api`; `ai` gets the recipients' AI tags from the frontend.
  `StudentAdminService.setTags` replaces a student's whole set.
- Implements `shared.security.PasswordConfirmation` and `shared.security.GuardianAccess`.

## Contract (`identity::api`)

- Facades: `UserDirectory` (`teacherId`, `findStudent(s)`, `guardianName`, `currentStudents`,
  `isCurrent`, `language` — of any user), `StudentGroups` (`findGroup(s)`, `groupsOf`), `Guardians`
  (`isGuardianOf`, `childrenOf` — current children, `guardiansOf` — at most two, any status). DTOs
  `StudentSummary`, `GroupSummary`, `GuardianSummary`, enum `StudentStatus`.
- Events: `StudentRegistered`, `StudentActivated`, `StudentDeactivated`, `StudentReactivated`,
  `GroupCreated`, `GroupChanged` (name / members, who joined / left), `GroupArchived`,
  `GuardianRegistered` (a new parent; `GuardianLinked` follows), `GuardianLinked`,
  `GuardianUnlinked` (`deactivated`: it was the last child). Consumers: `billing`, `schedule`,
  `meetings`.
- **Notices** ([ADR-0061](../adr/0061-modules-write-their-notifications.md)): `IdentityNotices`
  listens to `StudentActivated` synchronously and publishes `NoticeRequested` for the teacher: kind
  `STUDENT_ACTIVATED`, «Ученик присоединился к порталу» (`IdentityNoticeTexts`), link
  `/teacher/students`.

## Data

`users` (`own_name`, `avatar_key`, `avatar_type`, `language`, `color`, `default_topic`; `role`
includes `GUARDIAN`), `invites`, `refresh_tokens`, `student_groups`, `group_members`, `tags`,
`tag_values`, `student_tags`, `guardianships` (`guardian_id`, `student_id`, `created_at`; PK of
both). The full reset removes students, parents and photo files. `IdentityHousekeeping` removes
expired tokens and invites.

## REST

`/api/auth/**` (login, logout, refresh, invites), `/api/me` (+ `/password`, `/language`,
`/profile` — a student's own name, `/avatar` PUT multipart / DELETE), `/api/public/avatars/{key}`,
`/api/teacher/students/**`, `/api/teacher/groups/**`, `/api/teacher/profile`, `/api/teacher/tags`.

- **Parents:** `GET /api/teacher/students/{id}/guardians` → `[GuardianView]` (`{id, displayName,
  status, login, pendingInvite, studentIds}` — all the parent's children, deactivated included) in
  link order; `POST {displayName}` → 201 `{guardian, invite}`; `POST /link {guardianId}` →
  `GuardianView` (409 `guardian.already-linked`, 404 `guardian.not-found`);
  `POST /{guardianId}/invite` → `IssuedInvite`; `DELETE /{guardianId}` → 204. Errors: 404
  `student.not-found`, 422 `guardian.limit`, `account.deactivated`. `GET /api/teacher/guardians` —
  every parent. The student's `GET /api/me/guardians` → `[{displayName}]` (403
  `identity.students-only` for others); the parent's `GET /api/guardian/children` →
  `[StudentSummary]` of current children. `GET /api/auth/invites/{token}` answers `role` and
  `children` (first names).
- **Tags:** `GET /api/teacher/tags` → `[{id, name, kind, useInAi, values: [{id, label}], version}]`
  in order (`TEXT` — `values: []`); `POST {name, kind?, useInAi, values: [label]}` (`kind` defaults
  to `LIST`; values for `TEXT` or none for `LIST` → 400) → 201; `PUT /{id} {name, kind?, useInAi,
  values: [{id?, label}], version}` (missing `kind` keeps it) → `{tag, clearedStudents}` (409
  `concurrent.modification` or `tag.kind-used`, 422 `tag.value-unknown`); `PUT /order {ids}` (every
  tag once, else 422 `tag.order-invalid`); `DELETE /{id}` → `{clearedStudents}`. Other codes:
  `tag.not-found`, `tag.name-taken`, `tag.value-duplicate`, `tag.limit`.
- **Values on a student:** `PUT /api/teacher/students/{id}/tags {tagId: valueId | text | null}` —
  the whole set (null, blank or missing — cleared; text trimmed) → `StudentView`; 400
  `request.invalid` for an unknown tag, another tag's value or a text over 120; 404
  `student.not-found`. `StudentView.tags` is `{tagId: valueId | text}`;
  `GET /api/teacher/students?tag=<valueId>` keeps students with that list value.

## Frontend

`features/identity/`: `login/`, `invite/`, `colors/`, `groups/`, `tags/`, `account/`. Auth state,
guards and token refresh — `core/auth/`; avatars — `shared/ui/avatar.ts` (`tb-avatar`), photo
preparation — `shared/files/square-photo.ts`.

- **Member picker** (`groups/member-picker.ts`, exported via `parts.ts`): one searchable Students /
  Groups dropdown; its form value is an array of `MemberSelection` (`kind: STUDENT | GROUP`, `id`),
  deduplicated. Options take a name, optional detail and an unavailable flag (disabled); missing
  prefilled values stay visible by ID and removable; a selection limit serves single-recipient
  callers. It makes no HTTP requests and never expands groups: callers own grants or recipient
  snapshots (`member-recipients.ts`), including keeping explicit students when a group is removed.
- **Colours** (`colors/`): `TeacherColors` — by id, loaded by the teacher area's guard, used by
  every teacher list (accents on avatars and group icons, a ring around photos; row backgrounds keep
  surface roles); `tbChipColors`; `tb-label-color-field`.
- **Account** («Мой аккаунт»): profile hero, password, the teacher's name, photo, a student's own
  name; `tb-account-panel` takes «Уведомления» as a projected `<ng-template
  tbAccountNotifications>`, so `identity` imports no business feature
  ([ADR-0058](../adr/0058-frontend-feature-directions.md)). The student's and administrator's page
  is the composition feature `features/account/`; the teacher's is a Settings category.
- `features/students/` — the teacher's «Ученики», a composition feature with its own dictionary:
  `students-page.ts` — students and groups in one list pane on `tb-panes` with chips All · Groups ·
  Debtors · No messenger · Disabled (`roster.ts`; balances from billing, messengers from
  notifications); routes `/teacher/students/:id`, `/teacher/groups/:id`. `student-card.ts` — header
  (`card-head.ts`, shared with the group, no overflow menu) and tabs by `?tab=` (`card-tabs.ts`):
  Overview, Lessons, Homework, Payments, Profile — each tab is a part of its feature
  (`@features/<name>/parts`); the Profile tab edits in place, with disable / reactivate beside the
  password change. `student-form-dialog.ts` only creates (name + contact, invite link) and opens the
  card. `groups/` — `group-card.ts` (Overview, Lessons, Homework, Members, Profile),
  `group-form-dialog.ts` (create only), `group-members-tab.ts`, `group-profile-tab.ts`.
