# Students and groups

`features/students/` (`StudentsPage`, `StudentCard`, `GroupCard`): list-detail of one route,
`/teacher/students[/:studentId]` and `/teacher/groups/:groupId`; «Ученики» stays active on both
(`NavItem.alsoActive`). Tags follow the canvas «Ученики — эскизы» .

## List

- Filter chips all / groups / disconnected (`?filter=`; disconnected = students without access and
  archived groups). From expanded only the list scrolls.
- **Tag filter:** a menu chip shown while a list tag exists (free-text tags filter nothing). A value
  in force is `?tag=<valueId>`, unselects «all», hides the groups (they have no tags) and labels the
  chip «tag: value» (a name over 12 characters cut to its first word). On a phone the chip in force
  leads the row with «×» — *ours*: the row scrolls sideways and a filter in force must not hide.
- **Rows:** students by name, then groups (member count, not names). Balances come from billing,
  messengers from notifications, lessons from schedule; a failed read drops only its part. The trail
  is one status (debt or access / archive tag), absent when empty (`tb-list--own-trail`); no «⋮».
  Tags appear neither in rows nor in the card header.

## Creation and header

- The new-student form starts with the choice student / group and asks only name and contacts; the
  card then opens on the profile tab with the invitation link over it. A new group opens on its
  profile.
- `card-head.ts` (both cards): student actions «Итоги за период» (an icon link `summarize` with
  its name in the tooltip, first, a deactivated student too), message, payment and new lesson
  (`tb-lesson-dialog [studentId]`: who fixed, default title and length); a deactivated student
  keeps only the summary and payment.
  Group actions message (hidden without members), new lesson, archive; an archived group has none. A
  payment or lesson made here re-reads the balance and the lessons.
- **Course** (ADR-0071): the page reads `…/textbooks/courses` and `…/course-links` with the roster
  (a failed read leaves no chip and an empty select). The current course is the first header tag
  of the student and the group (`school` icon, secondary). The profile form of both has the field
  «Текущий курс» (`CourseField`, `@features/textbooks/parts`; «Без курса» first), written by the
  form's «Сохранить» (488.11a); disabled for a deactivated student and an archived group. The
  new-group form offers «Курс» while courses exist; a refused course leaves the new group without
  one (a toast), the group is kept.
- **Header summary** (488.10, there is no Обзор): the student's tags are the course, the access
  status (when not active), «Без мессенджера» (the warning only, while no messenger is connected;
  the connected ones are not listed) and the balance (debt / prepaid) on every tab. After the tags
  come M3 assist chips, each opening its tab: the next planned lesson «Занятие: Завтра, 15:00»
  (`schedule/teacher/student-next-lesson-chip.ts`, 60 days ahead, the group's too) and the works
  waiting for review «2 задания на проверке» (`homework/teacher/student-review-chip.ts`); a chip
  with nothing to show, or whose read failed, is absent. *Ours* (**M3** puts assist chips after
  the primary content and lets one show supplemental information).
- The «Связь» card of Профиль (488.11): the messengers (`student-channels.ts`) and the video
  room (`RoomPanel` with `bare`, 489.6) — one row like the messenger row: the icon, «Комната
  портала» (calls on), the external link's host or «Ссылка на видеовстречу не задана», the
  actions «Отправить ученику» and «Своя ссылка»; the link field (copy, replace, remove) shows only
  after «Своя ссылка» or while a link is set; the group's «Видеовстреча» card holds the same row.
  With no messenger connected it is one row «Мессенджер не подключён» with the action «Отправить
  ссылку на подключение» (not three rows «Не подключён»); with at least one connected, all three
  messengers are listed and the button stays below.

## Student tabs (`card-tabs.ts`, `CARD_TABS`, `?tab=`)

Занятия · Задания · Оплаты · Теги · Профиль; Занятия is the default and is left out of the address,
an unknown `?tab=` (an old `?tab=overview` too) opens it (488.11a: Теги is a tab again). Leaving
Профиль with unsaved changes — another tab, another student, another page — asks
«Отменить изменения?» (`injectLeaveCheck`, `canLeave` of the students page, `guardUnsaved`).

- **Lessons** (`schedule/teacher/student-lessons-tab.ts`): upcoming (`GET …/upcoming`) shows a
  series as one row with its rule and range, exceptions as rows of their own, and can expand to
  every date of 180 days; history (`GET …/history`, pages of 20) shows the shared summary and the
  old read-only private note. A group lesson shows the student's own attendance.
- **Tags** (`StudentTagsTab`, always present): a list tag saves on choosing, a free-text tag (max
  120) on blur or Enter, blank clears. The whole set goes in one `PUT …/tags`; a failure restores
  the old value. «What the AI will see» lists the AI tags the student has.
- **Profile** (`student-profile-tab.ts`, 488.11a): settings section cards (design-system «Profile
  sections») in one `.tb-settings-grid` (two columns while each gets 360 dp, else one), no
  headings between them: the form «Контакты» (name, email, phone), «Занятия» (default topic,
  course, colour), «Заметка», then what applies at once — the price (until 488.12), «Связь»,
  «Родители», «Вход в кабинет». While the form differs from the saved student, «Отмена» /
  «Сохранить» stand at the end of the card's tab row and a dot marks the tab (design-system «Card
  tab row»). «Сохранить» writes, each only if changed, `PUT …/students/{id}` (with the version)
  and `PUT …/textbooks/students/{id}/course`, in that order; a failed write shows its error over
  the sections and keeps the form, a write before it counts as saved, so a retry repeats only the
  rest. A newer version of the student refills only the fields not typed in. *Ours* (**M3**: a
  selection takes effect at once unless on a page that has to be saved): fields stay editable
  instead of a read view with a pencil.
- **Parents** (`student-guardians-card.ts`, ADR-0069), between «Связь» and «Вход в кабинет»: a
  segmented list of up to two parents (avatar, name, state — «Приглашение до …», «Входит как …», a
  reset link), «Новое приглашение» / «Сбросить пароль» and «Отвязать» as icon
  buttons at the end of a row; «Отвязать» asks first (danger confirmation: the last child unlinked
  deactivates the parent). The tonal «Пригласить родителя» (hidden at two parents and for a
  deactivated student) opens a form dialog: segmented buttons «Нового» / «Уже в портале» (only
  when the portal has a parent not linked to this student — a sibling's), a name or a select;
  a new parent gets the link at once in `invite-link-dialog.ts` (`forGuardian`). Under the list,
  while a parent is linked, the settings tile «Оплаты видит только родитель»
  (`billing/teacher/payments-visibility-switch.ts`, `GET/PUT …/billing/students/{id}/visibility`)
  saves at once and reloads when a parent is linked or unlinked.

## Group tabs (`GROUP_TABS`)

Занятия (the default) · Задания · Участники · Профиль; the header has the next-lesson chip. The
lessons feed without private notes; assignments of every member; members (removal saved at
once). Профиль (`group-profile-tab.ts`) as a student's: the form «Группа» (name) and «Занятия»
(default topic, course, colour), saved from the tab row («Сохранить» writes the group, then the
course), in one grid with the price of each member and the video room (none for an archived group).

## Period summary (`student-summary-page.ts`, 465.2)

`/teacher/students/:studentId/summary?from&to` (ADR-0072), back to the card.

- **Period**: «С» / «По» date fields in `tb-toolbar`; the last full month without `?from&to`; a
  choice of both days replaces the address. An end before the start or more than 6 months (as
  `ai.period-invalid`: `LocalDate.plusMonths` with the day clamped) shows an error message and
  reads nothing; «Печать» is disabled then. An unknown student — an empty state.
- **Facts**, two columns from a 56 rem pane, one below: `PeriodLessonsCard`
  (`@features/schedule/parts`, `GET …/schedule/students/{id}/report`): figures held and missed,
  a line with excused / cancelled by the student / late cancellations when any, every lesson with
  its outcome tag and «Что прошли»; `PeriodTasksCard` (`@features/homework/parts`, `GET
  …/homework/students/{id}/report`): set, handed in (on time · late), accepted, returned, every
  task (a link) with set / due dates, lateness and grade. Each card has its own load state.
- **Итоги с ИИ** (only when the AI is on; `PeriodSummaryPanel`, `@features/ai/parts`): optional
  wishes (≤ 4000), the student's AI tags as chips, the model pick and «Составить с ИИ» → `POST
  …/ai/period-summary`; errors under the wishes (`ai.period-empty`, `ai.period-invalid`, limits).
  The draft is an editable textarea with «Копировать» (clipboard, a toast); «Составить заново»
  replaces it. Nothing is saved or sent.
- **Print** (design-system §7 «Print»): the header, fields and buttons are `tb-no-print`; the paper
  gets the heading «<имя>: итоги с … по …», both fact cards and the draft rendered as Markdown.
