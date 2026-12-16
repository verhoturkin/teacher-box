import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { HelpArticleText } from '../help.models';
import { GUARDIAN_TOPICS } from '../help-topics';
import { ADMIN_ARTICLES as ADMIN_EN } from './admin/en';
import { ADMIN_ARTICLES as ADMIN_RU } from './admin/ru';
import { GUARDIAN_ARTICLES as GUARDIAN_EN } from './guardian/en';
import { GUARDIAN_ARTICLES as GUARDIAN_RU } from './guardian/ru';
import { STUDENT_ARTICLES as STUDENT_EN } from './student/en';
import { STUDENT_ARTICLES as STUDENT_RU } from './student/ru';
import { TEACHER_ARTICLES as TEACHER_EN } from './teacher/en';
import { TEACHER_ARTICLES as TEACHER_RU } from './teacher/ru';

type Texts = Readonly<Record<string, HelpArticleText>>;

/** «промт» → «промпт» in any case form (469.1). */
function promptSpelling(text: string): string {
  return text.replace(/(п|П)ромт/g, '$1ромпт');
}

/** Users see «доска портала» / “portal board”, not the editor's name (specific phrases first). */
const PORTAL_BOARD: readonly (readonly [string, string])[] = [
  ['**Доска Excalidraw** открывается прямо в портале', '**Доска портала** открывается'],
  ['**Доска Excalidraw** — своя доска портала:', '**Доска портала** — своя доска:'],
  ['Доска Excalidraw', 'Доска портала'],
  ['доска Excalidraw', 'доска портала'],
  ['доску Excalidraw', 'доску портала'],
  ['доски Excalidraw', 'доски портала'],
  ['Доски Excalidraw', 'Доски портала'],
  ['An **Excalidraw board** opens in the portal.', 'A **portal board** opens full screen.'],
  ['**Excalidraw boards** run in the portal,', '**Portal boards** are built in,'],
  ['An Excalidraw board', 'A portal board'],
  ['an Excalidraw board', 'a portal board'],
  ['Deleting an Excalidraw', 'Deleting a portal'],
  ['Excalidraw boards', 'Portal boards'],
];

function portalBoardName(text: string): string {
  return PORTAL_BOARD.reduce((result, [before, after]) => result.replaceAll(before, after), text);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const PARSED: unknown = JSON.parse(
  readFileSync(join(process.cwd(), 'src', 'testing', 'help-articles.fixture.json'), 'utf8'),
);

/** The texts as they were when each edition was one file (stage 367.2): do not regenerate it. */
const ORIGINAL: Record<string, unknown> = isRecord(PARSED) ? PARSED : {};

/** Reviewed additions in 0.48.2; the historical migration fixture stays unchanged. */
const LOADING_RU = `## Загрузка данных

При коротком ожидании индикатор не появляется. Если загрузка занимает больше 200 мс, появляется вращающаяся фигура. Данные показываются сразу по готовности. При включённом в системе уменьшении движения фигура остаётся неподвижной.

`;
/** Loading rows and motion (0.53.0): teacher and student editions only. */
const MOTION_RU =
  'Списки, пока грузятся, показывают бледные строки-заготовки, а переходы между страницами и окна двигаются плавно; при уменьшении движения остаётся короткое появление.';
const MOTION_EN =
  'Lists show pale placeholder rows while they load, and page changes and dialogs move smoothly; with reduced motion they just fade in briefly.';
const LOADING_EN = `## Loading data

Short requests finish without a loading indicator. After 200 ms, a rotating shape appears until the data is ready. If your device uses reduced motion, the shape stays still.

`;

/** Reviewed board capacity guidance from stage 392; keep the migration fixture unchanged. */
const BOARD_SIZE_RU = `## Размер доски

Когда доска почти заполнена, учитель видит подсказку. Откройте меню доски → «Резервные копии» →
«Сделать копию», затем создайте новую доску в «Материалах» для следующих занятий. Копия не уменьшает
размер исходной доски. Удалённые фигуры очищаются через 30 дней; вернуть их после этого можно из
копии доски, но не отменой старого удаления.

`;
const BOARD_SIZE_EN = `## Board size

When a board is nearly full, a hint appears for the teacher. Open the board menu → “Backups” →
“Make a backup”, then create a new board in Materials for your next lessons. Making a backup does
not reduce the original board’s size. Deleted shapes are cleared after 30 days; after that, recover
them from a board backup rather than undoing the old deletion.

`;

/** Reviewed backup guidance from stage 395 (failure notices, Drive retention): [baseline, now] per edition. */
const BACKUPS: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  'teacher.ru': [
    [
      'более старые портал удаляет после создания новой.\n',
      'более старые портал удаляет после создания новой.\n\nЕсли ночная копия не получилась, портал пришлёт ' +
        'уведомление во «Входящие» и в мессенджеры (тема «Ученики, календарь и копии»). Создайте копию вручную; ' +
        'если и она не создаётся, напишите администратору портала — причина в его журнале.\n\n' +
        // 475.3: backups are checked
        'Каждую копию портал проверяет сразу после создания. Копия, которая не прошла проверку, отмечена ' +
        '«повреждена»: восстановить её и отправить в Google Диск нельзя, о ней придёт уведомление — создайте ' +
        'новую и удалите повреждённую.\n',
    ],
    [
      'и ошибку, если не ушла.\n',
      'и ошибку, если не ушла. Если копия по расписанию или ручная не ушла сама, придёт и уведомление.\n',
    ],
    [
      'там они хранятся столько же, сколько на сервере (по умолчанию две недели).',
      'там хранятся три последние копии (число задаёт администратор), более старые остаются только на сервере.',
    ],
  ],
  'teacher.en': [
    [
      'Older backups are removed after a new one is created.\n',
      'Older backups are removed after a new one is created.\n\nIf the nightly backup fails, the portal sends ' +
        'you a notification in your inbox and messengers (topic “Students, calendar and backups”). Make a ' +
        'backup by hand; if that fails too, contact the portal administrator — the reason is in their log.\n\n' +
        'The portal checks every backup as soon as it is made. A backup that fails the check is marked ' +
        '“damaged”: it cannot be restored or sent to Google Drive, and you get a notification — make a new ' +
        'one and delete the damaged one.\n',
    ],
    [
      'The Drive panel shows the latest upload and any error.\n',
      'The Drive panel shows the latest upload and any error; when a new backup fails to upload on its own, ' +
        'you also get a notification.\n',
    ],
    [
      'Retention matches the server; pre-restore and pre-reset backups remain on the server only.',
      'It keeps the three newest backups (the administrator can change this); older ones, like ' +
        'pre-restore and pre-reset backups, stay on the server only.',
    ],
  ],
  'admin.ru': [
    [
      'на сервере и в Google Диске.\n',
      'на сервере и в Google Диске. В Google Диске, кроме того, остаются только последние копии — ' +
        '«Сколько копий хранить в Google Диске» (по умолчанию 3).\n\n' +
        'Копия, которая не прошла проверку после создания или перед восстановлением, отмечена «повреждена»: ' +
        'восстановить её нельзя, причина — в журнале.\n',
    ],
    // 473.1: the variable is no longer read
    [' Если адрес задан переменной TEACHERBOX_PUBLIC_URL, в портале он только показывается.', ''],
  ],
  'admin.en': [
    [
      'from both the server and Google Drive.\n',
      'from both the server and Google Drive. Google Drive also keeps only the newest backups: ' +
        '“Backups to keep in Google Drive”, with a default of 3.\n\n' +
        'A backup that fails its check after it is made or before a restore is marked “damaged”: it cannot ' +
        'be restored, and the reason is in the log.\n',
    ],
    [' If TEACHERBOX_PUBLIC_URL sets the address, it is read-only in the portal.', ''],
  ],
};

/** Reviewed voice answer guidance from stage 403.2: [baseline, now] of the homework article per edition. */
const VOICE: Readonly<Record<string, readonly [string, string]>> = {
  'student.ru': [
    '3. Нажмите «Сдать».\n',
    '3. Нажмите «Сдать».\n\nОтвет можно сказать голосом: **Записать голос** включает микрофон и показывает ' +
      'время записи, красная кнопка её останавливает. Перед сдачей запись можно прослушать, «Перезаписать» ' +
      'или «Удалить»; «Сдать» отправит её вместе с ответом. Если браузер не дал доступ к микрофону, ' +
      'разрешите его в настройках браузера и нажмите снова. Сданная запись тоже слушается прямо на ' +
      'странице.\n',
  ],
  'student.en': [
    '3. Choose “Hand in”.\n',
    '3. Choose “Hand in”.\n\nYou can also answer by voice: **Record voice** turns the microphone on and ' +
      'shows the recording time; the red button stops it. Before you hand it in, play the recording back, ' +
      'or choose “Record again” or “Delete”; “Hand in” sends it with your answer. If the browser has no ' +
      'access to the microphone, allow it in the browser settings and try again. Handed-in recordings ' +
      'play right on the page.\n',
  ],
  'teacher.ru': [
    'сколько работ ещё не сдано.',
    'сколько работ ещё не сдано. Голосовой ответ ученика слушается прямо в работе.',
  ],
  'teacher.en': [
    'the student’s response and attached images.',
    'the student’s response and attached images; a voice response plays right there.',
  ],
};

/** Free times of the day offered as chips in the move dialogs (stage 405.2). */
const FREE_TIMES: Record<string, readonly [string, string]> = {
  'teacher.ru': [
    '(или укажите своё). Если',
    '(или выберите своё: свободные окна дня вроде «9:00–11:30» подставляют начало, можно ввести любое; занятое время подсветится подсказкой). Если',
  ],
  'teacher.en': [
    'approve the suggested time or enter another. The portal',
    'approve the suggested time or pick another: the free windows of the day such as “9:00–11:30” fill in the start, or type any time yourself; a hint warns if it is taken. The portal',
  ],
  'student.ru': [
    'Выберите свободное время: попросить',
    'Под полем даты портал показывает свободные окна выбранного дня вроде «9:00–11:30»: нажмите на окно, чтобы подставить его начало, или введите любое время. Если время занято, под полем появится подсказка. Попросить',
  ],
  'student.en': [
    'Choose a free time; the portal',
    'Below the date field the portal offers the free windows of the chosen day such as “9:00–11:30”: tap one to fill in its start, or type any time yourself. If the time is taken, a hint says so. The portal',
  ],
};

/** Invitation page guidance (stage 406.1): [baseline, now] of the student login article. */
const INVITE: Readonly<Record<string, readonly [string, string]>> = {
  'student.ru': [
    'и вы в личном кабинете. Дальше',
    'и вы в личном кабинете. Логин — латиницей, цифрами, «.», «-», «_», от 3 до 50 символов. ' +
      'Если ссылка уже использована или устарела, нажмите «Войти» (или «В кабинет», если вы уже вошли) ' +
      'либо попросите учителя прислать новую. Дальше',
  ],
  'student.en': [
    'with those details. If',
    'with those details. The username is 3–50 characters: letters (a–z), numbers, dots, hyphens or ' +
      'underscores. If the link has already been used, choose “Sign in” (or “To my cabinet” if you are ' +
      'signed in). If',
  ],
};

/** Checklist keeps done steps (stage 406.2): [baseline, now] of the first-steps article. */
const CHECKLIST: Readonly<Record<string, readonly [string, string]>> = {
  'teacher.ru': [
    'в нём остаются только несделанные шаги',
    'в нём сделанные шаги отмечены галочкой',
  ],
  'teacher.en': [
    'tracks these steps and hides completed ones',
    'tracks these steps and keeps completed ones ticked',
  ],
};

/** The teacher's working hours (stage 405.3): [topic, baseline, now] per edition. */
const WORKING_HOURS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'settings',
      '([Оплаты](/teacher/help/billing)). «Правила»',
      '([Оплаты](/teacher/help/billing)), рабочее время — часы календаря, внутри них портал предлагает' +
        ' свободное время для переноса занятия. «Правила»',
    ],
    [
      'setup',
      'устройства. Валюта, длительность',
      'устройства. Рабочее время — часы календаря и свободного времени для переноса занятий.' +
        ' Валюта, длительность',
    ],
  ],
  'teacher.en': [
    [
      'settings',
      '[Payments](/teacher/help/billing)). Under “Rules”',
      '[Payments](/teacher/help/billing)), and your working hours: the calendar shows them, and free' +
        ' times to move a lesson are offered within them. Under “Rules”',
    ],
    [
      'setup',
      'device. Then choose a currency',
      'device. Your working hours set the hours of the calendar and of free times to move a lesson.' +
        ' Then choose a currency',
    ],
  ],
};

/** Moderating a call, its chat, the board and the floating window (408.2–410.1, 421.2): [topic, baseline, now] of the call articles. */
/** The review sheet without quick phrases (421.4): [topic, baseline, now]. */
const REVIEW_SHEET: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'homework',
      '- **Комментарий ученику** и быстрые фразы под ним — «Отлично», «Есть ошибка», «Перепроверь»;',
      '- **Комментарий ученику**;',
    ],
  ],
  'teacher.en': [['homework', ' Quick comments help with common responses.', '']],
};

const CALL_MODERATION: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'calls',
      '- **Выйти из звонка**',
      '- **Управление участником** — на плитке другого участника откройте меню «⋮». «Выключить' +
        ' микрофон» отключает ему звук (он сможет включить его снова); «Удалить из звонка»' +
        ' спросит подтверждение, после чего участник увидит, почему звонок закончился, и сможет' +
        ' войти снова.\n- **Доска ученика** — в меню «Настройки звонка» выберите участника: его' +
        ' доски откроются в новой вкладке, звонок продолжится.\n- **Чат** — сообщения всем участникам звонка; число на кнопке —' +
        ' непрочитанные. Чат видят только участники звонка, после звонка он не сохраняется.' +
        '\n- **Поверх других окон** — в Chrome и Edge на компьютере звонок переходит в маленькое' +
        ' окно поверх других вкладок и программ: название звонка, плитки, микрофон, камера и' +
        ' «Выйти», а вы работайте в портале: откройте доску, задания, расписание. «Вернуть во' +
        ' вкладку» или закрытие окна вернёт звонок в портал. В других браузерах и на телефоне' +
        ' звонок остаётся в большом окне — для работы рядом откройте портал в новой вкладке.' +
        '\n- **Выйти из звонка**',
    ],
    // 421.2: one floating mode, the mini window is gone
    [
      'calls',
      '- **Свернуть** — звонок продолжится в маленьком окне в углу, а вы работайте в портале:' +
        ' откройте доску, задания, расписание. Окно можно перетащить в другой угол. «Развернуть»' +
        ' вернёт большое окно.\n',
      '',
    ],
    // 502.1: PiP during local screen sharing
    [
      'calls',
      '- **Показать экран** — на компьютере можно показать окно, вкладку или весь экран.',
      '- **Показать экран** — на компьютере можно показать окно, вкладку или весь экран.' +
        ' В Chrome и Edge звонок сразу переходит в маленькое окно поверх других окон с камерами' +
        ' участников (без повтора вашего экрана) и кнопкой «Остановить»; если браузер не разрешил' +
        ' открыть окно автоматически, нажмите «Свернуть в миниатюру» над экраном.',
    ],
  ],
  'teacher.en': [
    [
      'calls',
      '- **Leave call:**',
      '- **Moderate:** on another participant’s tile, open the “⋮” menu. “Turn off microphone”' +
        ' mutes them (they can turn it on again); “Remove from call” asks for confirmation, then' +
        ' the person sees why the call ended and can rejoin.\n- **Student’s board:** in the call “Settings” menu, pick a participant: their' +
        ' boards open in a new tab and the call carries on.\n- **Chat:** message everyone in the' +
        ' call; the number on the button shows unread messages. Only people in the call see the' +
        ' chat, and it isn’t saved after the call.\n- **Float over other windows:** in Chrome and' +
        ' Edge on a computer, the call moves to a small window above other tabs and apps, with' +
        ' the call name, tiles, microphone, camera and Leave call, so you can use boards,' +
        ' assignments or other portal pages. “Back to the tab” or closing that window brings the' +
        ' call back to the portal. In other browsers and on a phone, the call stays in the full' +
        ' window; open the portal in another tab to work alongside it.\n- **Leave call:**',
    ],
    [
      'calls',
      '- **Minimise:** keep the call in a small movable window while using boards, assignments' +
        ' or other portal pages. On a phone it becomes a bar above the bottom navigation.' +
        ' “Expand” restores the full window.\n',
      '',
    ],
    // 502.1: PiP during local screen sharing
    [
      'calls',
      '- **Share screen:** on a computer, share a window, browser tab or entire screen.',
      '- **Share screen:** on a computer, share a window, browser tab or entire screen.' +
        ' In Chrome and Edge, the call opens in a floating mini-window showing the other' +
        ' participants’ cameras (without mirroring your own screen) and a “Stop” button; if the' +
        ' browser did not open it automatically, select “Minimise to mini-window”.',
    ],
  ],
  'student.ru': [
    [
      'lesson',
      '«Выйти из звонка» — красная кнопка.',
      '«Чат» открывает переписку со всеми в звонке, число на кнопке — непрочитанные сообщения;' +
        ' после звонка чат не сохраняется. В Chrome и Edge на компьютере «Поверх других окон»' +
        ' переносит звонок в маленькое окно над другими вкладками и программами — откройте' +
        ' доску или задание, разговор продолжится; «Вернуть во вкладку» вернёт его. Когда вы' +
        ' включаете показ экрана, такое окно открывается само с камерами участников и кнопкой' +
        ' «Остановить» (если не открылось — нажмите «Свернуть в миниатюру»). В других' +
        ' браузерах откройте портал в новой вкладке. «Выйти из звонка» — красная кнопка.',
    ],
    [
      'lesson',
      ', а «Свернуть» оставит звонок в маленьком окне — откройте доску или задание, разговор' +
        ' продолжится.',
      '.',
    ],
  ],
  'student.en': [
    [
      'lesson',
      '- choose “Leave call” to leave.',
      '- choose “Chat” to message everyone in the call; the number on the button shows unread' +
        ' messages, and the chat isn’t saved after the call;\n- choose “Float over other windows”' +
        ' in Chrome or Edge on a computer to keep talking in a small window above other tabs and' +
        ' apps while you use a board or work on an assignment; “Back to the tab” brings it back.' +
        ' When you share your screen, that mini-window opens automatically with the other' +
        ' participants’ cameras and a “Stop” button (if it does not, choose “Minimise to' +
        ' mini-window”). In other browsers, open the portal in another tab;\n- choose “Leave' +
        ' call” to leave.',
    ],
    [
      'lesson',
      '- choose “Minimise” to keep talking while you use a board or work on an assignment;\n' +
        '- choose “Expand” to return to the full call window;\n',
      '',
    ],
  ],
};

const DISK_USAGE_RU = [
  'журнал и настройки без паролей и личных данных.',
  ' В «Ресурсах» видно, сколько занимают база данных, файлы, копии на сервере и восстановления.' +
    ' Метка «Меньше последней копии» значит, что следующая копия может не поместиться:' +
    ' освободите место или удалите старые копии.',
] as const;
const DISK_USAGE_EN = [
  'redacted settings and system information.',
  ' “Resources” shows how much space the database, files, backups on the server and restores' +
    ' take up. “Less than the last backup” means the next backup may not fit: free up some space' +
    ' or delete old backups.',
] as const;

/** The pane drag handle (424.1): one paragraph in the appearance article of the teacher. */
const PANE_HANDLE: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'appearance',
      'выйти из портала.\n',
      'выйти из портала.\n\nНа большом экране границу между двумя панелями, например списком учеников и ' +
        'карточкой ученика, можно перетащить за ручку, чтобы сделать панель шире; двойной щелчок по ручке ' +
        'возвращает обычную ширину. Ширина запоминается на этом устройстве.\n',
    ],
  ],
  'teacher.en': [
    [
      'appearance',
      'Settings and Help near the bottom.\n',
      'Settings and Help near the bottom.\n\nOn a large screen, drag the handle between two panes, such as ' +
        'the student list and the student card, to widen one of them; double-click it to go back to the ' +
        'standard width. The portal remembers the width on this device.\n',
    ],
  ],
};

/** Typed or picked dates and times, the clock (425.5): one paragraph in the schedule article. */
const DATE_TIME: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      '## Нерабочее время\n',
      '**Дата и время.** Их можно вписать (например, «17.11.2026», «14:30» или «1430») или выбрать: ' +
        'значок календаря открывает календарь в окне по центру экрана, значок часов — циферблат со временем.\n\n## Нерабочее время\n',
    ],
  ],
  'teacher.en': [
    [
      'schedule',
      '## Time off\n',
      '**Date and time.** Type the date and time (for example “17.11.2026”, “14:30” or “1430”) or pick them: the ' +
        'calendar icon opens a calendar in a dialog, and the clock icon opens a dial.\n\n## Time off\n',
    ],
  ],
  'student.ru': [
    [
      'schedule',
      'Учитель получит запрос и ответит',
      'Дату и время можно вписать (например, «17.11.2026», «14:30» или «1430») или выбрать: ' +
        'значок календаря открывает календарь в окне по центру экрана, значок часов — циферблат со временем.\n\nУчитель получит запрос и ответит',
    ],
  ],
  'student.en': [
    [
      'schedule',
      'Your teacher will receive the request',
      'Type the date and time (for example “17.11.2026”, “14:30” or “1430”) or pick them: the calendar ' +
        'icon opens a calendar in a dialog, and the clock icon opens a dial.\n\nYour teacher will receive the request',
    ],
  ],
};

/** A tap on a whole notification row opens it (429.2): [topic, baseline, now] of the notifications article. */
const TAP_ROW: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'notifications',
      'проведите по нему пальцем влево или вправо.',
      'проведите по нему пальцем влево или вправо. Нажатие на само уведомление открывает связанную ' +
        'страницу (занятие, задание) и закрывает окно; уведомление без ссылки просто читается. ' +
        'Прочитанные уведомления удаляются через год.',
    ],
    [
      'ai',
      'до следующего месяца.',
      'до следующего месяца. Список запросов хранится 12 месяцев; за более старые месяцы остаются ' +
        'только итоги.',
    ],
  ],
  'teacher.en': [
    [
      'notifications',
      'swipe an item left or right to mark it as read.',
      'swipe an item left or right to mark it as read. Tapping a notification opens the page it is ' +
        'about (a lesson, a task) and closes the panel; a notification with no link is just for reading. ' +
        'Read notifications are deleted after a year.',
    ],
    [
      'ai',
      'unavailable until the next month.',
      'unavailable until the next month. The request list is kept for 12 months; for older months ' +
        'only the totals remain.',
    ],
  ],
};

/** Two cards of Today, no debt rows (427.1): [topic, baseline, now] of the first-steps article. */
const TWO_CARDS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'first-steps',
      'в конце карточки «Нужно сделать» есть список',
      'под карточками дел есть список',
    ],
    [
      'first-steps',
      '- **Нужно сделать** — неотмеченные занятия, запросы учеников, работы на проверку и долги. Нажмите ' +
        'на нужную запись, чтобы перейти к действию. Здесь же можно отметить занятие «Проведено» или ' +
        '«Пропуск».\n- **Финансы** — поступления за месяц и долги учеников.',
      '- **Отметить занятия** — прошедшие занятия без отметки и под ними запросы учеников на перенос или ' +
        'отмену. Отметьте занятие «Проведено» или «Пропуск» прямо в строке, у группы — отметьте ' +
        'посещаемость.\n- **Проверить работы** — сданные работы, которые ждут проверки. Нажмите ' +
        '«Проверить», чтобы открыть работу.\n\nУ каждой карточки свой счётчик. Карточка без дел ' +
        'скрывается; если дел нет совсем, вы увидите «Срочных дел нет». Длинный список показывает, ' +
        'сколько записей ещё осталось.\n\n- **Финансы** — поступления за месяц, общий долг и число ' +
        'должников. Кто именно должен, смотрите в разделе «Оплаты».',
    ],
  ],
  'teacher.en': [
    ['first-steps', 'checklist under “To do” on', 'checklist under the task cards on'],
    [
      'first-steps',
      '- **To do** brings together lessons awaiting an outcome, student requests, submissions to review ' +
        'and outstanding balances. Choose “Completed” or “Missed” to record an outcome; for groups, ' +
        'record attendance. Long lists show a count of additional items.\n- **The monthly summary** ' +
        'shows payments received this month and outstanding balances.',
      '- **Mark lessons** lists past lessons awaiting an outcome, with student requests to move or ' +
        'cancel a lesson below them. Choose “Completed” or “Missed” in the row to record an outcome; ' +
        'for groups, record attendance.\n- **Review submissions** lists work waiting for your review. ' +
        'Choose “Review” to open it.\n\nEach card has its own count and disappears when there is ' +
        'nothing in it; when both are clear, you will see “Nothing urgent”. Long lists show a count of ' +
        'additional items.\n\n- **The monthly summary** shows payments received this month, the total ' +
        'outstanding and how many students owe. See “Payments” for who they are.',
    ],
  ],
  'student.en': [
    [
      'appearance',
      'recent feedback, your lesson credit and materials.',
      'recent feedback, and your lesson credit.',
    ],
  ],
};

/** One lesson, one row on Today (432.2): [topic, baseline, now] of the first-steps article. */
const ONE_ROW: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'first-steps',
      'Это главная страница учителя: ближайшее занятие,',
      'Это главная страница учителя: занятия на сегодня,',
    ],
    [
      'first-steps',
      '- **Следующее занятие** — время начала и длительность, ученик или группа, тема и доски. Нажмите ' +
        '«Начать урок» (во время занятия — «Войти в урок»). После окончания карточка покажет следующее ' +
        'занятие.\n- **Занятия сегодня** — список под карточкой следующего занятия: время, с кем и ' +
        'статус; ближайшее занятие выделено. На телефоне этот список и итоги недели тоже доступны в ' +
        'общей ленте.',
      '- **Занятия сегодня** — время, с кем и статус каждого занятия. Текущее или ближайшее раскрыто: ' +
        '«Идёт · ещё 25 мин» или «Через 40 мин», время окончания, ученик или группа, тема и последняя ' +
        'доска. Если у занятия есть звонок, там же кнопка «Начать урок» (во время занятия — «Войти в ' +
        'урок»). После окончания раскроется следующее. Если сегодня занятий нет, список называется ' +
        '«Ближайшее занятие» и показывает его день.',
    ],
  ],
  'teacher.en': [
    [
      'first-steps',
      'Your next lesson appears first, with its time, duration, topic, boards and “Start lesson” ' +
        'button. The button changes to “Join lesson” while the lesson is running. Before and during a ' +
        'lesson, the card shows a countdown or the time remaining. After it ends, the next lesson ' +
        'appears automatically.\n\n- **Lessons today** lists the day’s lessons and their status, with ' +
        'the next one highlighted.',
      '- **Lessons today** lists the day’s lessons and their status. The current or next lesson is ' +
        'expanded: a countdown or the time remaining, the end time, the student or group, the topic and ' +
        'the last board used. If the lesson has a call, “Start lesson” is there too (“Join lesson” ' +
        'while it is running). When it ends, the next lesson expands. With no lessons today, the card ' +
        'is called “Next lesson” and shows its day.',
    ],
  ],
};

/** «Позвать» on Today (432.3): [topic, baseline, now] of the calls article. */
const SUMMON: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'calls',
      '## Во время звонка',
      '## Позвать ученика\n\nЕсли урок уже идёт, а ученика в звонке нет, на главной странице в строке урока появится «… ещё не в звонке» и кнопка «Позвать» (у группы — «Позвать остальных»). Ученик получит уведомление в кабинет и мессенджеры с кнопкой входа в звонок. Позвать одного ученика можно раз в три минуты. Если уроки идут по внешней ссылке, кнопки нет: портал не знает, кто в звонке.\n\n## Во время звонка',
    ],
  ],
  'teacher.en': [
    [
      'calls',
      '## Call controls',
      '## Call in a student\n\nIf a lesson has started and a student hasn’t joined the call, their lesson row on the home page shows “… hasn’t joined the call yet” with “Call in” (“Call in the rest” for a group). The student gets a notification in their account and messengers with a button to join. You can call in the same student once every three minutes. Lessons with an external link have no button, as the portal can’t tell who is in the call.\n\n## Call controls',
    ],
  ],
};

/** Who waits in the call (450.1): [topic, baseline, now] of the calls and lesson articles. */
const CALL_PRESENCE: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'calls',
      'Позвать одного ученика можно раз в три минуты. Если уроки',
      'Позвать одного ученика можно раз в три минуты. Когда ученик войдёт, строка сменится на «… ждёт в звонке» (у группы — «Все ждут в звонке»), а кнопка исчезнет; когда войдёте и вы, строка пропадёт. Если уроки',
    ],
  ],
  'teacher.en': [
    [
      'calls',
      'student once every three minutes. Lessons with',
      'student once every three minutes. Once they join, the row says “… is waiting in the call” (“Everyone is waiting in the call” for a group) and the button goes; when you join too, the line disappears. Lessons with',
    ],
  ],
  'student.ru': [
    [
      'lesson',
      'сколько осталось. Перенести',
      'сколько осталось. Если учитель уже в звонке портала, на карточке появится «Учитель ждёт в звонке». Перенести',
    ],
  ],
  'student.en': [
    [
      'lesson',
      'during the lesson, it shows the time remaining. Once',
      'during the lesson, it shows the time remaining. If your teacher is already in the portal call, the card says “Your teacher is waiting in the call”. Once',
    ],
  ],
};

/** Google Calendar setup in a dialog (437.1): [topic, baseline, now] of the calendars article. */
const CALENDAR_SETUP: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'calendars',
      '«Настройки» → «Занятия» → «Google Календарь» → подключите аккаунт. Тогда:',
      '«Настройки» → «Занятия» → «Google Календарь» → «Подключить Google». В первый раз откроется окно с шагами в Google Cloud: выполните их, вставьте Client ID и Client secret и сохраните. Затем снова нажмите «Подключить Google» и разрешите доступ. Тогда:',
    ],
  ],
  'teacher.en': [
    [
      'calendars',
      'Open “Settings” → “Lessons” → “Google Calendar” and connect your account.',
      'Open “Settings” → “Lessons” → “Google Calendar” and click “Connect Google”. The first time, a window shows the Google Cloud steps: follow them, paste the Client ID and Client secret, and save. Then click “Connect Google” again and allow access.',
    ],
  ],
};

/** «Написать всем» left the Students page for «Создать» (448.11): [topic, baseline, now] of the notifications article. */
const WRITE_ALL: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'notifications',
      '«Написать всем» на странице «Ученики», «Создать» → «Сообщение» на любой странице',
      '«Создать» → «Сообщение» на любой странице',
    ],
  ],
  'teacher.en': [
    [
      'notifications',
      'Choose “Message all” on the Students page, “Create” → “Message”,',
      'Choose “Create” → “Message” on any page,',
    ],
  ],
};

/** The current lesson across the top of Today (448.10): [topic, baseline, now] of the first-steps article. */
const HERO_ROW: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'first-steps',
      'После окончания раскроется следующее. Если',
      'После окончания раскроется следующее. На широком экране оно стоит отдельной яркой карточкой во всю ширину над остальными. Если',
    ],
  ],
  'teacher.en': [
    [
      'first-steps',
      'When it ends, the next lesson expands. With',
      'When it ends, the next lesson expands. On a wide screen it sits in its own bright card across the top. With',
    ],
  ],
};

/** Parents on the student card (453.1, ADR-0069). */
const PARENTS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'students',
      '«Новое приглашение» или «Сбросить пароль».',
      '«Новое приглашение» или «Сбросить пароль». Между видеовстречей и входом — карточка **«Родители»** (см. ниже).',
    ],
    [
      'students',
      '## Теги учеников',
      '## Родители\n\nУ ученика может быть до двух родителей. Родитель входит в портал со своим логином и видит всё, что видит ребёнок, — расписание, задания с ответами и комментариями, оплаты, — но ничего не меняет.\n\n1. Откройте карточку ученика → «Профиль» → «Родители» → **Пригласить родителя**.\n2. **Нового** — впишите имя и нажмите «Пригласить»: портал покажет ссылку-приглашение, отправьте её родителю. По ссылке родитель увидит имена детей, придумает логин и пароль.\n3. **Уже в портале** — родитель другого ученика, например брата или сестры: выберите его и нажмите «Привязать». Ссылка не нужна.\n\nВ строке родителя видно «Приглашение до …» или «Входит как …». Кнопка со ссылкой выдаёт новое приглашение или сбрасывает пароль. **Отвязать** убирает родителя у этого ученика; если других детей у него нет, его вход отключается.\n\nПока у ученика есть родитель, в той же карточке есть переключатель **«Оплаты видит только родитель»**. Включите его, если платит родитель: ученик не увидит баланс и историю оплат и не получит напоминаний о долге. Ученик видит в «Моём аккаунте», кто его родители.\n\n## Теги учеников',
    ],
  ],
  'teacher.en': [
    [
      'students',
      'video meeting changes apply immediately. “Portal access”',
      'video meeting changes apply immediately. “Parents” lists the student’s parents (see below). “Portal access”',
    ],
    [
      'students',
      '## Student tags',
      '## Parents\n\nA student can have up to two parents. A parent signs in with their own username and sees what the child sees: lessons, homework with answers and comments, and payments. They cannot change anything.\n\n1. Open the student’s Profile tab → “Parents” → **Invite a parent**.\n2. **Someone new**: enter their name and choose “Invite”. Copy the invitation link and send it to the parent. The invitation names their children; the parent chooses a username and password.\n3. **Already on the portal**: pick a parent of another student, such as a brother or sister, and choose “Link”. No link is needed.\n\nEach parent’s entry shows when their invitation expires or the username they sign in with. The link button issues a new invitation or a password reset. **Unlink** removes the parent from this student; if they have no other children on the portal, their account is deactivated.\n\nWhile the student has a parent, the same card has the **Only parents see payments** switch. Turn it on if the parent pays: the student will no longer see their balance, payment history or debt reminders. Students can see who their parents are in “My account”.\n\n## Student tags',
    ],
  ],
};

/** Parents in the student's schedule and payments articles (455.1): [topic, baseline, now] per edition. */
const PARENT_NOTES: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'student.ru': [
    [
      'schedule',
      'даже если оно повторяется каждую неделю.',
      'даже если оно повторяется каждую неделю.\n\nЗапрос мог отправить и ваш родитель: тогда у него пометка «Запрос родителя (Имя)». Отозвать его можно так же, как свой, а ответ учителя придёт вам обоим.',
    ],
    [
      'billing',
      '«Оплаты» показывает сводку вверху и историю ниже.',
      '«Оплаты» показывает сводку вверху и историю ниже. Если учитель скрыл оплаты (их тогда видит родитель), раздела «Оплаты» в кабинете нет.',
    ],
  ],
  'student.en': [
    [
      'schedule',
      'applies only to the date you selected.',
      'applies only to the date you selected.\n\nYour parent may have sent a request too: it is marked “Parent’s request (Name)”. You can withdraw it just like your own, and your teacher’s reply goes to you both.',
    ],
    [
      'billing',
      '“Payments” shows your balance, lesson price and transaction history.',
      '“Payments” shows your balance, lesson price and transaction history. If your teacher has hidden payments (a parent sees them instead), there is no “Payments” section.',
    ],
  ],
};

/** Parents' requests, notifications and bot menu (454.3): [topic, baseline, now] per edition. */
const PARENT_REQUESTS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'students',
      'оплаты, — но ничего не меняет.',
      'оплаты, — и получает уведомления ребёнка (что именно — выбирает сам). Сдать задание за ребёнка он не может, а попросить перенести или отменить занятие — может.',
    ],
    [
      'schedule',
      'Ученик может попросить отменить или перенести занятие — в личном кабинете или через бота. Запрос',
      'Ученик или его родитель может попросить отменить или перенести занятие — в личном кабинете или через бота; запрос родителя помечен «от родителя» с его именем, а ваш ответ получат и ученик, и родитель. Запрос',
    ],
    [
      'bot',
      '## Как пользоваться',
      '## Для родителей\n\nРасписание детей, баланс каждого ребёнка, перенос и отмена занятия ребёнка — если детей несколько, бот спросит, для кого.\n\n## Как пользоваться',
    ],
  ],
  'teacher.en': [
    [
      'students',
      'and payments. They cannot change anything.',
      'and payments, and gets the child’s notifications (choosing which ones). They cannot hand in work, but they can request a reschedule or cancellation.',
    ],
    [
      'schedule',
      'Students can request a reschedule or cancellation in the portal or bot. Requests',
      'Students and their parents can request a reschedule or cancellation in the portal or bot. A parent’s request is marked “from a parent” with their name, and both the student and the parent get your reply. Requests',
    ],
    [
      'bot',
      '## Using the bot',
      '## Parent actions\n\nParents can view their children’s schedules and balances, and request a reschedule or cancellation for a child. If they have more than one child, the bot asks which one.\n\n## Using the bot',
    ],
  ],
};

/** The lesson heroes show the elapsed bar and an action row (457.1): [topic, baseline, now]. */
const HERO_BAR: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'first-steps',
      'над остальными. Если',
      'над остальными: во время урока на ней полоса прошедшего времени, внизу — доска, «Позвать» и кнопка входа. Если',
    ],
  ],
  'teacher.en': [
    [
      'first-steps',
      'across the top. With',
      'across the top: during the lesson it shows a bar of the time passed, and below are the board, “Call in” and the join button. With',
    ],
  ],
  'student.ru': [
    ['lesson', 'сколько осталось. Если', 'сколько осталось и полосу прошедшего времени. Если'],
  ],
  'student.en': [
    [
      'lesson',
      'it shows the time remaining. If',
      'it shows the time remaining and a bar of the time passed. If',
    ],
  ],
};

/** Automatic YouTube captions of a new link (459.2): [topic, baseline, now] of the homework article. */
const AUTO_CAPTIONS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'homework',
      '«Настроить» открывает окно видео поверх редактора (на телефоне — во весь экран): название, «Субтитры YouTube» (если субтитров несколько — на разных языках, авторские и автоматические, — выберите нужные',
      'Для ссылки YouTube портал сразу берёт субтитры на языке ролика (авторские, иначе автоматические) — под плиткой появится «Субтитры: английский, автоматические · Сменить язык». «Сменить язык» открывает меню дорожек; расшифровку, которую вы правили, портал заменит только после вопроса, а готовую никогда не перезапрашивает. Если субтитров нет или их не удалось получить, под плиткой будет «У видео нет субтитров» или «Не удалось получить субтитры · Повторить». «Настроить» открывает окно видео поверх редактора (на телефоне — во весь экран): название, «Субтитры YouTube» (выбрать дорожку',
    ],
  ],
  'teacher.en': [
    [
      'homework',
      'Select the settings button on a tile to open the video in a window over the editor (full screen on a phone). There you can rename the video, import YouTube captions (if several tracks are available, choose one',
      'For a YouTube link, the portal imports the captions in the video’s language straight away (the creator’s, otherwise auto-generated ones), and the tile shows “Captions: English, auto-generated · Change language”. “Change language” lists the tracks; if you have edited the transcript, the portal asks before replacing it, and it never re-imports an existing transcript. If there are no captions or they can’t be fetched, the tile says “This video has no captions” or “Couldn’t get the captions · Retry”. Select the settings button on a tile to open the video in a window over the editor (full screen on a phone). There you can rename the video, import YouTube captions (choose a track',
    ],
  ],
};

/** Courses (460.2): [topic, baseline, now] of the textbooks, students, groups and homework articles. */
const COURSES: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'textbooks',
      '3. Выберите вид — «Учебник», «Рабочая тетрадь» или «Другое» — и курс (например, «Английский, 5 класс»): курсы других учебников портал подскажет.',
      '3. Выберите вид — «Учебник», «Рабочая тетрадь» или «Другое» — и **Курс** из списка (или «Без курса»). Курсы заводятся в окне «Курсы» (см. ниже).',
    ],
    [
      'textbooks',
      '5. В общем поле «Ученики и группы» найдите и отметьте тех, кому открыт учебник. Метки можно убрать крестиком, весь выбор — очистить. Учебник группы видят все её ученики.',
      '5. В общем поле «Ученики и группы» найдите и отметьте тех, кому открыт учебник. Метки можно убрать крестиком, весь выбор — очистить. Учебник группы видят все её ученики. Пункт **«Ученики курса»** открывает учебник всем, чей текущий курс — этот, и участникам групп с этим курсом; новый ученик курса увидит учебник сразу. Сам курс учебник никому не открывает.\n\n## Курсы\n\nКурс — программа вроде «Английский A2» или «ОГЭ математика». Им отмечают учебники, задания, учеников и группы. В «Материалах» под строкой поиска — чипы курсов «Все · <курсы> · Без курса»: они отбирают учебники, выбранный курс остаётся в адресе страницы. «⋮» рядом с чипами → **Курсы** (пока курсов нет — кнопка «Курсы»):\n\n- впишите название и нажмите «Добавить» — курс встанет в конец списка;\n- ✎ — переименовать (Enter сохраняет, Esc отменяет);\n- перетащите курс за ручку (или стрелками ↑ ↓ на ней) — в этом порядке идут чипы и списки;\n- 🗑 — удалить после подтверждения: учебники, задания, ученики и группы останутся, но без курса, а учебники «Ученикам курса» для них закроются.\n\nТекущий курс ученика или группы выбирается в их карточке: «Профиль» → «Курс» ([Ученики и приглашения](/teacher/help/students)).',
    ],
    [
      'textbooks',
      'Каждый учебник — карточка: сверху обложка (первая страница PDF или сама картинка; у файла Word обложки нет — там значок формата), под ней название, вид, курс и кому открыт. Фильтры — «Все», «Учебники», «Рабочие тетради», «Другое», поиск находит учебник по названию. Нажмите на название, чтобы открыть учебник в новой вкладке (PDF и картинки открываются в браузере, файл Word скачивается). В меню «⋮» карточки:',
      'Каждый учебник — карточка: сверху обложка (первая страница PDF или сама картинка; у файла Word обложки нет — там значок формата), под ней название, вид, курс и кому открыт. Фильтры — «Все», «Учебники», «Рабочие тетради», «Другое» и чипы курсов, поиск находит учебник по названию и курсу. Нажмите на название, чтобы открыть учебник в новой вкладке (PDF и картинки открываются в браузере, файл Word скачивается). В меню «⋮» карточки:',
    ],
    [
      'textbooks',
      '- **Изменить** — вид, название, курс, страницы Word, учеников и группы;',
      '- **Изменить** — вид, название, курс, страницы Word, учеников, группы и «Учеников курса»;',
    ],
    [
      'students',
      'Вкладка **Профиль** — всё, что вы знаете об ученике, меняется прямо на ней. «Данные ученика»: имя, почта, телефон, заметка (видна только вам), тема по умолчанию и цвет — поменяйте поля и нажмите «Сохранить» под ними («Отмена» вернёт сохранённое). Ниже — цена занятия (своя «Сохранить»), **видеовстреча** (действия в ней сохраняются сразу, [Видеовстречи](/teacher/help/meetings)) и «Вход в кабинет»: логин (его ученик выбирает сам, поэтому он только для просмотра), до какого дня действует ссылка и кнопка новой ссылки — «Новое приглашение» или «Сбросить пароль». Между видеовстречей и входом — карточка **«Родители»** (см. ниже).',
      'Вкладка **Профиль** — всё, что вы знаете об ученике, меняется прямо на ней. «Данные ученика»: имя, почта, телефон, заметка (видна только вам), тема по умолчанию и цвет — поменяйте поля и нажмите «Сохранить» под ними («Отмена» вернёт сохранённое). Ниже — **Курс** (текущий курс ученика, сохраняется сразу после выбора, [Учебники](/teacher/help/textbooks); он же — чип в шапке карточки), цена занятия (своя «Сохранить»), **видеовстреча** (действия в ней сохраняются сразу, [Видеовстречи](/teacher/help/meetings)) и «Вход в кабинет»: логин (его ученик выбирает сам, поэтому он только для просмотра), до какого дня действует ссылка и кнопка новой ссылки — «Новое приглашение» или «Сбросить пароль». Между видеовстречей и входом — карточка **«Родители»** (см. ниже).',
    ],
    [
      'groups',
      '2. Впишите название, отметьте учеников и нажмите «Создать».',
      '2. Впишите название, отметьте учеников, при желании выберите **Курс** и нажмите «Создать».',
    ],
    [
      'groups',
      '- **Профиль** — название, тема по умолчанию и цвет («Сохранить» под полями), цена занятия для каждого участника и видеовстреча.',
      '- **Профиль** — название, тема по умолчанию и цвет («Сохранить» под полями), **курс** группы (сохраняется сразу, виден чипом в шапке; участникам открыты учебники «Ученикам курса»), цена занятия для каждого участника и видеовстреча.',
    ],
    [
      'homework',
      '3. В «Кому» добавьте учеников и группы. Ученик из нескольких групп получит задание один раз. Если снять группу, личный выбор ученика сохранится. «К следующему занятию» ставит срок на начало ближайшего занятия этих учеников — выберите другой срок, если нужно.',
      '3. В «Кому» добавьте учеников и группы. Ученик из нескольких групп получит задание один раз. Если снять группу, личный выбор ученика сохранится. «К следующему занятию» ставит срок на начало ближайшего занятия этих учеников — выберите другой срок, если нужно. Под «Кому» — **Курс** задания (виден, когда в «Материалах» заведены курсы, [Учебники](/teacher/help/textbooks)); он сохраняется вместе с заданием.',
    ],
  ],
  'teacher.en': [
    [
      'textbooks',
      '3. Choose Textbook, Workbook or Other, and optionally enter a course. Existing course names are suggested.',
      '3. Choose Textbook, Workbook or Other, and pick a **Course** from the list, or “No course”. Courses are managed in the Courses dialog (see below).',
    ],
    [
      'textbooks',
      '5. Select students and groups to share it with. Remove a chip to deselect a recipient, or clear the selection. Group sharing includes all current members.',
      '5. Select students and groups to share it with. Remove a chip to deselect a recipient, or clear the selection. Group sharing includes all current members. Choose **Students of a course** to share it with everyone whose current course it is and with the members of groups on that course; a student who joins the course sees it straight away. Setting the textbook’s course alone shares it with nobody.\n\n## Courses\n\nA course is a programme such as “English A2” or “GCSE Maths”. Textbooks, assignments, students and groups can be marked with one. Below the search field in Materials, the course chips “All · <courses> · No course” filter the textbooks; the chosen course stays in the page address. Choose ⋮ next to the chips → **Courses** (or the Courses button while there are none) to:\n\n- add a course: type its name and choose “Add”; it goes to the end of the list;\n- rename it with ✎ (Enter saves, Esc cancels);\n- drag it by its handle, or use ↑ and ↓ on the handle, to set the order of the chips and lists;\n- delete it after confirming: its textbooks, assignments, students and groups stay without a course, and textbooks shared with its students close to them.\n\nSet a student’s or a group’s current course on their Profile tab → “Course” ([Students and invitations](/teacher/help/students)).',
    ],
    [
      'textbooks',
      'Search by title and select a resource to open it. PDFs and images open in the browser; Word files download. The ⋮ menu provides:',
      'Search by title or course, filter by course and select a resource to open it. PDFs and images open in the browser; Word files download. The ⋮ menu provides:',
    ],
    [
      'textbooks',
      '- **Edit:** change its type, title, course, Word page count and sharing.',
      '- **Edit:** change its type, title, course, Word page count and sharing, including students of a course.',
    ],
    [
      'students',
      '- **Profile:** name, email, phone, private note, default topic and colour. Save these fields together. The lesson price has its own Save button; video meeting changes apply immediately. “Parents” lists the student’s parents (see below). “Portal access” shows the read-only username and invitation or reset link details.',
      '- **Profile:** name, email, phone, private note, default topic and colour. Save these fields together. **Course** is the student’s current course: it saves as soon as you choose it and appears as a chip in the card header (see [Textbooks](/teacher/help/textbooks)). The lesson price has its own Save button; video meeting changes apply immediately. “Parents” lists the student’s parents (see below). “Portal access” shows the read-only username and invitation or reset link details.',
    ],
    [
      'groups',
      '2. Enter a name, select the students and choose “Create”.',
      '2. Enter a name, select the students, optionally choose a **Course**, and choose “Create”.',
    ],
    [
      'groups',
      '- **Profile:** name, default topic, colour, price per member and video meeting link.',
      '- **Profile:** name, default topic, colour, the group’s **course** (saved as soon as you choose it and shown as a chip in the header; members see textbooks shared with students of the course), price per member and video meeting link.',
    ],
    [
      'homework',
      '3. Under “To”, add students and groups. Students in more than one selected group receive the assignment once. Removing a group keeps any students also selected individually. “By the next lesson” sets the due date to the start of those students’ next lesson; pick another option if you prefer.',
      '3. Under “To”, add students and groups. Students in more than one selected group receive the assignment once. Removing a group keeps any students also selected individually. “By the next lesson” sets the due date to the start of those students’ next lesson; pick another option if you prefer. Below “To”, choose the assignment’s **Course** (shown once you have courses in Materials, see [Textbooks](/teacher/help/textbooks)); it is saved with the assignment.',
    ],
  ],
};

/** Lesson plans and their bank (461.3): [topic, baseline, now] of the textbooks article. */
const PLANS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'textbooks',
      'Ученик видит открытые ему учебники в своём разделе «Материалы» и может их скачать.',
      'Ученик видит открытые ему учебники в своём разделе «Материалы» и может их скачать.\n\n## Планы уроков\n\nВкладка **«Планы»** «Материалов» — банк планов уроков: оригиналы, из которых урок получает свою копию. На карточке — название, курс и «Использовано N раз» (сколько уроков взяли копию). Чипы курсов и поиск работают и здесь.\n\n1. «Новый план» — откроется редактор плана: название, **Курс**, текст плана (Markdown, переключатель «Текст · Просмотр»).\n2. **Учебники** — «Добавить учебник», выберите учебник и страницы (пусто — весь учебник). Если у плана есть курс, предлагаются только учебники этого курса. ✎ меняет страницы, ✕ убирает учебник; до 20 учебников.\n3. **Видео** — вставьте ссылку (до 5 видео). У видео YouTube расшифровка подставится сама, на языке видео; «Сменить язык» выбирает другие субтитры. Ученик видит расшифровку, только если включено «Показывать расшифровку ученику».\n4. План сохраняется сам через секунду-другую после каждой правки («сохранено · ЧЧ:ММ»). **«Готово»** сохраняет остальное и возвращает в «Материалы».\n\nВ меню «⋮» карточки: **Изменить** — открыть редактор; **Удалить…** — убрать план из банка после подтверждения (планы уроков, сделанные из него, останутся). Правка оригинала в банке не меняет копии на уроках.\n\nПлан, составленный для урока, попадает в банк сам при первом «Готово». В его редакторе в «⋮» — **«Сохранить в банк»** (оригинала ещё нет) или **«Обновить в банке»** (оригинал заменится этим планом, портал спросит подтверждение).',
    ],
  ],
  'teacher.en': [
    [
      'textbooks',
      'Students find shared resources under Materials and can download them. For assignment-specific page access, see [Homework](/teacher/help/homework).',
      'Students find shared resources under Materials and can download them. For assignment-specific page access, see [Homework](/teacher/help/homework).\n\n## Lesson plans\n\nThe **Plans** tab of Materials is the bank of lesson plans: the originals a lesson takes its own copy from. Each card shows the title, the course and how many times it was used. The course chips and the search work here too.\n\n1. Choose “New plan” to open the plan editor: a title, a **Course** and the plan text (Markdown, with “Text · Preview”).\n2. **Textbooks**: choose “Attach a textbook”, then the textbook and its pages (leave blank for the whole textbook). When the plan has a course, only that course’s textbooks are offered. ✎ changes the pages, ✕ removes the textbook; up to 20 textbooks.\n3. **Videos**: paste a link (up to 5 videos). A YouTube video gets its transcript automatically, in the video’s language; “Change language” picks other captions. Students see a transcript only when “Show transcript to students” is on.\n4. The plan saves itself a moment after each change (“saved · HH:MM”). **Done** saves the rest and takes you back to Materials.\n\nThe card’s “⋮” menu has **Edit**, which opens the editor, and **Delete…**, which removes the plan from the bank after you confirm (lesson plans made from it stay). Editing a bank original does not change the copies on lessons.\n\nA plan written for a lesson goes into the bank automatically the first time you choose Done. Its editor’s “⋮” menu has **Save to bank** (no original yet) or **Update in bank** (the original is replaced with this plan after you confirm).',
    ],
  ],
};

/** The lesson plan in the lesson card (461.4): [topic, baseline, now] of the schedule and textbooks articles. */
const LESSON_PLAN: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      '## Итоги урока',
      '## План урока\n\nВ карточке занятия — раздел «План урока». Пока плана нет, нажмите **«Составить»** — откроется редактор плана этого урока; курс подставится из курса ученика или группы. План сохраняется сам и сразу привязывается к уроку; «Готово» возвращает в расписание. **«Из банка»** — выберите план из банка и нажмите «Взять»: урок получит свою копию, оригинал в банке не изменится. У отменённого занятия нового плана не бывает.\n\nКогда план есть, в карточке видны его название, страницы учебников и видео. «Открыть» — редактор плана урока; «⋮» → **«Убрать из урока»** после подтверждения убирает план и удаляет копию этого урока (оригинал в банке остаётся). Ученики занятия и их родители видят план в своей карточке занятия: текст, страницы учебников и видео; расшифровку — только если вы её показываете. Подробнее о планах — в статье «Учебники».\n\n## Итоги урока',
    ],
    [
      'textbooks',
      'План, составленный для урока, попадает в банк сам при первом «Готово».',
      'План урока составляют из карточки занятия («Составить» или «Из банка», см. «Расписание и запросы»). План, составленный для урока, попадает в банк сам при первом «Готово».',
    ],
  ],
  'teacher.en': [
    [
      'schedule',
      '## Share a lesson summary',
      '## Lesson plan\n\nA lesson’s details have a Lesson plan section. With no plan yet, choose **Write** to open the editor of this lesson’s plan; the course is filled in from the student’s or group’s course. The plan saves itself and is attached to the lesson straight away; Done takes you back to the schedule. Choose **From bank**, pick a plan and choose Use: the lesson gets its own copy and the bank original stays as it is. A cancelled lesson cannot take a new plan.\n\nOnce a lesson has a plan, its details show the title, the textbook pages and the videos. Open takes you to the plan editor. In the “⋮” menu, **Remove from lesson** removes the plan after you confirm and deletes this lesson’s copy; the bank original stays. Students in the lesson and their parents see the plan in their lesson details: the text, the textbook pages and the videos, with a transcript only when you show it. See Textbooks for more about plans.\n\n## Share a lesson summary',
    ],
    [
      'textbooks',
      'A plan written for a lesson goes into the bank automatically the first time you choose Done.',
      'Lesson plans are made from a lesson’s details (Write or From bank; see Schedule and requests). A plan written for a lesson goes into the bank automatically the first time you choose Done.',
    ],
  ],
  'student.ru': [
    [
      'schedule',
      '## Групповые занятия',
      '## План урока\n\nЕсли учитель подготовил план занятия, он виден в карточке занятия в разделе «План урока»: текст плана, страницы учебников (их можно открыть или скачать) и видео с плеером. Расшифровку видео видно, только если учитель её показывает.\n\n## Групповые занятия',
    ],
  ],
  'student.en': [
    [
      'schedule',
      '## Group lessons',
      '## Lesson plan\n\nIf your teacher has prepared a plan for a lesson, you’ll find it in the lesson details under Lesson plan: the plan text, the textbook pages (open or download them) and the videos with a player. A video transcript appears only when your teacher shows it.\n\n## Group lessons',
    ],
  ],
};

/** The AI assistant of the plan editor (464.2): [topic, baseline, now] of the textbooks article. */
const PLAN_AI: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'textbooks',
      'План урока составляют из карточки занятия',
      '**«С ИИ»** в шапке редактора (и в «Плане» карточки занятия, пока плана нет) открывает помощника: опишите урок, отметьте, на что опереться — страницы учебников и видео с расшифровкой из плана, — и придёт черновик. ИИ знает тему занятия, итоги предыдущего урока и теги учеников урока, которые учитываются в ИИ. «Заменить план» или «Вставить в конец» переносит черновик в план (при замене страницы добавленных учебников сужаются до тех, что выбрал ИИ); пока вы не нажали, план не меняется. Кнопка есть, только когда подключена модель («Настройки» → «ИИ-помощник»).\n\n' +
        'План урока составляют из карточки занятия',
    ],
  ],
  'teacher.en': [
    [
      'textbooks',
      'Lesson plans are made from a lesson’s details',
      '**With AI** in the editor header (and in the lesson card’s Plan section while it has no plan) opens the assistant: describe the lesson, tick what it should draw on — the textbook pages and videos with a transcript in the plan — and a draft comes back. The AI knows the lesson’s topic, the summary of the previous lesson and the AI tags of the lesson’s students. “Replace the plan” or “Insert at the end” moves the draft into the plan (a replace also narrows the attached textbooks to the pages the AI chose); nothing changes until you press it. The button appears only when a model is connected (Settings → AI assistant).\n\n' +
        'Lesson plans are made from a lesson’s details',
    ],
  ],
};

/** Профиль in cards (467.4): [topic, baseline, now] of the students article. */
const PROFILE_CARDS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'students',
      'меняется прямо на ней. «Данные ученика»: имя, почта, телефон, заметка (видна только вам), тема по умолчанию и цвет — ' +
        'поменяйте поля и нажмите «Сохранить» под ними («Отмена» вернёт сохранённое). Ниже — **Курс**',
      'меняется прямо на ней; на широком экране карточки стоят в две колонки. «Данные ученика»: имя, почта, телефон, заметка ' +
        '(видна только вам); «Занятия»: тема по умолчанию и цвет. В каждой из них поменяйте поля и нажмите её «Сохранить» ' +
        '(«Отмена» вернёт сохранённое). Дальше — **Курс**',
    ],
  ],
  'teacher.en': [
    [
      'students',
      '- **Profile:** name, email, phone, private note, default topic and colour. Save these fields together. **Course**',
      '- **Profile:** cards in two columns on a wide screen. “Student details” holds the name, email, phone and private note; ' +
        '“Lessons” holds the default topic and colour. Each of them has its own Save button. **Course**',
    ],
  ],
};

/** One «Создать» in Materials (467.5): [topic, baseline, now] of the homework article. */
const ONE_CREATE: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'homework',
      '«Создать» → «Задание» в «Материалах» сразу создаёт шаблон',
      'На телефоне «Материалы» → «Создать» → «Задание» сразу создаёт шаблон',
    ],
  ],
  'teacher.en': [
    [
      'homework',
      '“Create” → “Assignment” in Materials creates a template',
      'On a phone, “Materials” → “Create” → “Assignment” creates a template',
    ],
  ],
};

/** One caption language said at once, saved prompts in the plan's AI pane, lessons of a deactivated student (468.1–468.3): [topic, baseline, now]. */
const CHECK_062: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'homework',
      '«Сменить язык» открывает меню дорожек; расшифровку',
      '«Сменить язык» открывает меню дорожек (если других языков нет, под плиткой так и написано); расшифровку',
    ],
    [
      'ai',
      'ИИ напишет название, текст и страницы учебников ([Учебники](/teacher/help/textbooks)).',
      'ИИ напишет название, текст и страницы учебников ([Учебники](/teacher/help/textbooks)). «Мои запросы» подставят сохранённый промт.',
    ],
    [
      'students',
      'История занятий, оплат и заданий сохранится.',
      'История занятий, оплат и заданий сохранится, а будущие занятия отменятся, повтор его занятий прекратится, из групповых занятий он выйдет.',
    ],
  ],
  'teacher.en': [
    [
      'homework',
      '“Change language” lists the tracks;',
      '“Change language” lists the tracks (if there are no other languages, the tile says so);',
    ],
    [
      'ai',
      'the draft brings a title, the plan text and textbook pages ([Textbooks](/teacher/help/textbooks)).',
      'the draft brings a title, the plan text and textbook pages ([Textbooks](/teacher/help/textbooks)). “My prompts” fills in a saved prompt.',
    ],
    [
      'students',
      'keeping lesson, payment and homework history.',
      "keeping lesson, payment and homework history. Upcoming lessons are cancelled: the student's recurring lessons stop and they leave upcoming group lessons.",
    ],
  ],
};

/** «Что прошли» in the lesson card: the toggle, the autosave, nothing sent (469.2–469.3): [topic, baseline, now]. */
/** 471.5: the teacher's account has a page of its own and left the settings. */
/** 473.1: the import of old variables and its «moved» list are gone: [topic, baseline, now]. */
const NO_IMPORT: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'admin.ru': [
    [
      'settings',
      '## Перенесено в настройки учителя\n\nЧасовой пояс, валюта, правила занятий, адрес портала, боты и подключения Google теперь задаёт учитель в своих «Настройках». Если в .env остались их переменные, портал перечисляет их вверху страницы: значения уже перенесены, строки можно удалить из .env.\n\n',
      '',
    ],
  ],
  'admin.en': [
    [
      'settings',
      '## Moved to the teacher’s settings\n\nThe time zone, currency, lesson rules, portal address, bots and Google connections are now set by the teacher in their own “Settings”. If .env still contains their variables, the page lists them at the top. Their values have already been moved, so you can delete those lines from .env.\n\n',
      '',
    ],
  ],
};

const OWN_ACCOUNT: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'settings',
      '- **Мой аккаунт** — «Профиль» (фото, имя), «Вход» (логин, «Сменить…» пароль, «Выйти»), «Оформление» (тема и язык) и «Уведомления»: куда присылать, что присылать, тихие часы. Изменения сохраняются сразу. Тот же раздел открывается пунктом с вашим именем внизу панели слева (на телефоне — под кнопкой ☰).\n',
      '«Мой аккаунт» — отдельная страница, её открывает пункт с вашим именем внизу панели слева (на телефоне — под кнопкой ☰): «Профиль» (фото, имя), «Вход» (логин, «Сменить…» пароль, «Выйти»), «Оформление» (тема и язык) и «Уведомления»: куда присылать, что присылать, тихие часы. Изменения сохраняются сразу.\n\n',
    ],
  ],
  'teacher.en': [
    [
      'settings',
      '- **My account:** Profile (photo, name), Sign-in (username, password, sign out), Appearance (theme and language) and Notifications (where and what to send, quiet hours). Changes save immediately. You can also open it by selecting your name in navigation.\n',
      '“My account” is a page of its own: select your name at the bottom of the navigation (on a phone, under ☰). It holds Profile (photo, name), Sign-in (username, password, sign out), Appearance (theme and language) and Notifications (where and what to send, quiet hours). Changes save immediately.\n\n',
    ],
  ],
};
const OWN_ACCOUNT_SUMMARY: Readonly<Record<string, string>> = {
  'teacher.ru': 'Портал, занятия, ученики, мессенджеры, ИИ-помощник, данные',
};

const SUMMARY_CARD: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      'Итоги начавшегося занятия (кроме отменённого и индивидуального «Пропуска») пишутся прямо в его карточке. «Что прошли» видят ученики занятия; пока итогов нет, там стоит тема занятия — дополните её. «Тема следующего занятия» подставится в тему следующего занятия, если там пусто. «Сохранить» только сохраняет; «Отправить ученику» сохраняет и присылает ученикам уведомление «Итоги урока». Если включён ИИ-помощник, «Черновик» составит «Что прошли» по теме, заданиям, привязанным к уроку, и вашим словам — это черновик, правьте его. Прошедшие занятия с итогами собраны в «Истории» на вкладке «Занятия» ученика и группы; там же видны заметки для себя, написанные раньше, — новых заметок больше нет. Через бота: после «Проведено» нажмите «Записать итоги» и отправьте текст.',
      'Итоги начавшегося занятия (кроме отменённого и индивидуального «Пропуска») пишутся прямо в его карточке, в блоке «Что прошли». Текст видят ученики занятия в «Истории занятий»; он сохраняется сам через пару секунд после ввода и при закрытии карточки — кнопки сохранения и уведомления нет. Если включён ИИ-помощник, «Черновик» составит «Что прошли» по теме, заданиям, привязанным к уроку, и вашим словам — это черновик, правьте его. Прошедшие занятия с итогами собраны в «Истории» на вкладке «Занятия» ученика и группы; там же видны заметки для себя, написанные раньше, — новых заметок больше нет. Через бота: после «Проведено» нажмите «Записать итоги» и отправьте текст.',
    ],
    [
      'schedule',
      'Если к уроку привязан план, поля «Что прошли» сразу не видно: в итогах стоит **«Прошли по плану»**, и ученики увидят именно это. Если что-то пошло иначе, нажмите **«Не всё по плану»** и запишите только отличия — ученик увидит «Прошли по плану» и их. «Черновик» в таком уроке пишет только отличия по вашим словам, а бот спрашивает, что прошло не по плану. Отправить итоги можно и без отличий.',
      'Если к уроку привязан план, у «Что прошли» есть переключатель **«По плану | Не всё по плану»**. При «По плану» поля нет, и ученики увидят «Прошли по плану». Если что-то пошло иначе, выберите **«Не всё по плану»** и запишите только отличия — ученик увидит «Прошли по плану» и их. «Черновика» в таком уроке нет, а бот спрашивает, что прошло не по плану.',
    ],
  ],
  'teacher.en': [
    [
      'schedule',
      '“What we covered” is visible to the lesson’s students and initially shows the lesson topic. “Next lesson topic” fills the next lesson’s topic if that field is empty. “Save” keeps your changes; “Send to student” or “Send to students” also sends a Lesson summary notification.',
      '“What we covered” is visible to the lesson’s students in their lesson history. It saves automatically a couple of seconds after you stop typing and when you close the details; there is no Save button and no notification.',
    ],
    [
      'schedule',
      'If AI is enabled, “Generate draft” uses the lesson topic, the assignments linked to the lesson and your notes to suggest a summary. Review it before sending. Completed lessons with summaries appear in the student or group’s lesson history. In the bot, choose “Add summary” after recording a completed lesson.',
      'If AI is enabled, “Generate draft” uses the lesson topic, the assignments linked to the lesson and your notes to suggest a summary. Review it before you leave it. Completed lessons with summaries appear in the student or group’s lesson history. In the bot, choose “Add summary” after recording a completed lesson.',
    ],
    [
      'schedule',
      'If the lesson has a plan, the summary shows **“Covered as planned”** instead of the “What we covered” field, and that is what students see. If something was different, choose **“Not everything went to plan”** and note only the changes: students see “Covered as planned” followed by them. For these lessons, “Generate draft” writes only the changes from your notes, and the bot asks what didn’t go to plan. You can send the summary without any changes.',
      'If the lesson has a plan, “What we covered” has a toggle, **“As planned | With changes”**. With “As planned” there is no field, and students see “Covered as planned”. If something was different, choose **“With changes”** and note only the changes: students see “Covered as planned” followed by them. For these lessons there is no “Generate draft”, and the bot asks what didn’t go to plan.',
    ],
  ],
  'student.ru': [
    [
      'schedule',
      'Когда учитель отправит итоги, придёт уведомление «Итоги урока». Их можно прочитать в карточке занятия («Что прошли»), а все проведённые занятия собраны в списке «История занятий» на странице «Расписание». Тему уведомлений можно отключить в «Моём аккаунте». Если урок шёл по плану, там написано «Прошли по плану», а под «Не по плану» — что было иначе.',
      'Что прошли на занятии, учитель пишет в его карточке («Что прошли»), а все проведённые занятия собраны в списке «История занятий» на странице «Расписание». Отдельного уведомления об итогах нет. Если урок шёл по плану, там написано «Прошли по плану», а под «Не по плану» — что было иначе.',
    ],
  ],
  'student.en': [
    [
      'schedule',
      'When your teacher sends a summary, you will receive a “Lesson summary” notification. Open the lesson and read “What we covered”. Completed lessons are also listed in “Lesson history” on the Schedule page. You can turn off summary notifications in “My account”. If the lesson followed its plan, you will see “Covered as planned”, with anything different listed under “Changes to the plan”.',
      'Your teacher writes what you covered in the lesson details (“What we covered”). Completed lessons are also listed in “Lesson history” on the Schedule page. There is no separate summary notification. If the lesson followed its plan, you will see “Covered as planned”, with anything different listed under “Changes to the plan”.',
    ],
  ],
};

/** The release review of 0.61.0 (467.1): the AI lesson plan in the AI article, [topic, baseline, now]. */
const RELEASE_061: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'ai',
      '\n- **Черновик проверки** — на странице проверки работы.',
      '\n- **Черновик плана урока** — «С ИИ» в редакторе плана (и в «Плане» карточки занятия, пока плана нет): опишите урок, отметьте ' +
        'страницы учебников и видео плана — ИИ напишет название, текст и страницы учебников ([Учебники](/teacher/help/textbooks)).' +
        '\n- **Черновик проверки** — на странице проверки работы.',
    ],
  ],
  'teacher.en': [
    [
      'ai',
      'Lesson summaries also offer AI drafts in the lesson details.',
      'Lesson summaries also offer AI drafts in the lesson details.\n\nFor a **lesson plan**, choose “With AI” in the plan editor (or in ' +
        'the lesson card’s Plan section while it has no plan): describe the lesson and tick the plan’s textbook pages and videos; the ' +
        'draft brings a title, the plan text and textbook pages ([Textbooks](/teacher/help/textbooks)).',
    ],
  ],
};

/** «Итоги за период» (465.2): [topic, baseline, now] of the students and AI articles. */
const PERIOD_SUMMARY: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'students',
      'Рядом три кнопки: **Написать**',
      'Рядом кнопки: **Итоги за период** (значок со списком, см. ниже), **Написать**',
    ],
    [
      'students',
      '## Ссылки и доступ',
      '## Итоги за период\n\nКнопка **Итоги за период** в шапке карточки открывает страницу с итогами ученика. Вверху — даты «С» и «По»: сначала это прошлый полный месяц, период — не длиннее 6 месяцев (если конец раньше начала или период длиннее, страница скажет об этом). Ниже — факты: **Занятия** (сколько проведено и пропущено, кто предупредил или отменил, каждое занятие с итогом и «Что прошли») и **Задания** (выдано, сдано — в срок и с опозданием, принято, на доработке; название открывает задание).\n\nЕсли подключён ИИ-помощник, кнопка **Составить с ИИ** напишет черновик итогов по занятиям, их планам и заданиям периода — разделы «Что прошли», «Задания», «Получается», «Трудности», «Что дальше». В «Пожеланиях» можно попросить, например, коротко и для родителей (на каком языке пожелания — на том и черновик). Черновик правится прямо на странице; **Копировать** кладёт текст в буфер обмена, **Печать** печатает факты и черновик без меню и кнопок. Итоги не сохраняются и никому не отправляются — скопируйте их, например, в сообщение родителям.\n\n## Ссылки и доступ',
    ],
    [
      'ai',
      '\n\n## Системные промты',
      '\n- **Итоги за период** — в карточке ученика: «Итоги за период» → «Составить с ИИ». ИИ сам читает занятия, планы и задания выбранных дат (до 6 месяцев) и пишет черновик, который можно поправить, скопировать и распечатать; он не сохраняется ([Ученики](/teacher/help/students)).\n\n## Системные промты',
    ],
  ],
  'teacher.en': [
    [
      'students',
      'record a payment or schedule a lesson.\n',
      'record a payment or schedule a lesson; the list icon opens their period summary.\n',
    ],
    [
      'students',
      '## Invitations and access',
      '## Period summary\n\nChoose **Period summary** (the list icon in the student’s header) to see how a period went. Set the “From” and “To” dates: the page opens on the last full month, and a period can be up to six months long. **Lessons** shows how many were completed or missed, which were excused or cancelled, and each lesson with what was covered. **Homework** shows what was set, handed in on time or late, accepted and returned; select a title to open the work.\n\nIf the AI assistant is connected, **Write with AI** drafts a summary from the period’s lessons, lesson plans and homework: what was covered, the homework, what is going well, the difficulties and the next steps. Add your wishes if you like, for example “short, for the parents”; the draft is written in the language of your wishes, or in Russian without any. Edit the draft on the page, then choose **Copy** to put it on the clipboard or **Print** to print the facts and the draft without menus or buttons. The summary is neither saved nor sent to anyone.\n\n## Invitations and access',
    ],
    [
      'ai',
      '\n\n## Customise system prompts',
      '\n\nFor a student’s **period summary**, open their card and choose “Period summary” → “Write with AI”. The AI reads the lessons, lesson plans and homework of the chosen dates (up to six months) itself; you can edit, copy and print the draft, which is not saved ([Students](/teacher/help/students)).\n\n## Customise system prompts',
    ],
  ],
};

/** Homework at lessons and the bank of assignments (462.2): [topic, baseline, now] of the schedule and homework articles. */
const LESSON_HOMEWORK: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      '## Итоги урока\n\nИтоги начавшегося',
      '## Домашнее задание к уроку\n\nВ карточке занятия под планом — раздел «Домашнее задание»: привязанные к уроку задания с их состоянием («Не выдано», «Выдано», «На проверке»). **«Задать»** открывает редактор задания для этого урока: ученики занятия уже выбраны, курс взят из плана (или из курса ученика или группы), страницы учебников и видео плана уже добавлены — уберите лишнее, срок — к следующему занятию. Задание привязывается к уроку при первом сохранении. **«Привязать»** — выберите недавнее задание учеников занятия, которое ещё не привязано ни к одному уроку, или задание из банка: из банка ученикам занятия создаётся черновик-копия, его можно открыть, поправить и выдать. «⋮» → **«Отвязать»** убирает задание из урока, само задание остаётся. У отменённого занятия новых заданий не бывает.\n\n## Итоги урока\n\nИтоги начавшегося',
    ],
    [
      'schedule',
      'прошли» по теме, заданиям и вашим словам',
      'прошли» по теме, заданиям, привязанным к уроку, и вашим словам',
    ],
    [
      'homework',
      '## Удалить задание\n',
      '## Банк заданий\n\nБанк — оригиналы заданий для повторного использования, вкладка «Задания» в «Материалах» (с фильтром по курсу). Задание попадает в банк само, когда вы впервые его выдаёте; задание, взятое из банка, новых оригиналов не добавляет. В «⋮» редактора — **«Сохранить в банк»**, а если оригинал уже есть — **«Обновить в банке»**: после подтверждения оригинал заменится этим заданием, уже выданные копии не изменятся. «Новое задание» в «Материалах» сразу создаёт задание банка: у него нет учеников и срока, «Готово» возвращает в «Материалы». На карточке — «Использовано N раз»; «⋮» → «Изменить», «Удалить…» (задания учеников, сделанные из оригинала, останутся). Взять задание из банка для урока — «Привязать» в карточке занятия (см. «Расписание и запросы»).\n\n## Удалить задание\n',
    ],
  ],
  'teacher.en': [
    [
      'schedule',
      '## Share a lesson summary',
      '## Lesson homework\n\nBelow the plan, a lesson’s details have a Homework section listing the assignments linked to the lesson and their status (Not set, Set, To review). **Set** opens the assignment editor for this lesson: the lesson’s students are already chosen, the course comes from the plan (or from the student’s or group’s course), the plan’s textbook pages and videos are already added — remove what you don’t need — and the due date is the next lesson. The assignment is linked to the lesson when it is first saved. **Link** lets you pick a recent assignment of the lesson’s students that isn’t linked to any lesson yet, or an assignment from the bank: a bank assignment becomes a draft copy for the lesson’s students, which you can open, edit and set. In the “⋮” menu, **Unlink** takes the assignment off the lesson; the assignment itself stays. A cancelled lesson cannot take new homework.\n\n## Share a lesson summary',
    ],
    [
      'schedule',
      'uses the lesson topic, assignments and your notes',
      'uses the lesson topic, the assignments linked to the lesson and your notes',
    ],
    [
      'homework',
      '## Add a quiz\n',
      '## Assignment bank\n\nThe bank keeps assignment originals for reuse, on the Assignments tab of Materials (with the course filter). An assignment goes into the bank automatically the first time you set it; one taken from the bank adds no new original. In the editor’s “⋮” menu, choose **Save to bank**, or **Update in bank** when an original exists: after you confirm, the original is replaced with this assignment, and copies already set stay as they are. New assignment in Materials creates a bank assignment straight away: it has no students or due date, and Done takes you back to Materials. Each card shows how many times it was used; its “⋮” menu has Edit and Delete… (students’ assignments made from it stay). To use a bank assignment for a lesson, choose Link in the lesson’s details (see Schedule and requests).\n\n## Add a quiz\n',
    ],
  ],
};

/** «Материалы» as list-detail, «банк» → «шаблоны» (466.1): [topic, baseline, now] of the teacher articles. */
const MATERIALS_PANES: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'boards',
      'Доски — вкладка раздела «Материалы» (рядом вкладка «Учебники», [Учебники](/teacher/help/textbooks)): все доски в одном месте, карточками с картинкой доски. Поиск над карточками находит доску по названию или по имени ученика (названию группы). Доска бывает двух видов:',
      'Доски — пункт «Доски» в списке раздела «Материалы» (там же учебники, [Учебники](/teacher/help/textbooks)): все доски в одном месте, карточками с картинкой доски. Поиск над карточками находит доску по названию или по имени ученика (названию группы), меню «Фильтр» отбирает «Все», «На портале» или «Внешние». Доска бывает двух видов:',
    ],
    [
      'boards',
      '1. «Создать» → «Доска» (на телефоне — «Материалы» → «Новая доска»).',
      '1. «Создать» → «Доска» (на телефоне — «Материалы» → «Создать» → «Доска»).',
    ],
    ['homework', '## Банк заданий', '## Шаблоны заданий'],
    [
      'homework',
      'Банк — оригиналы заданий для повторного использования, вкладка «Задания» в «Материалах» (с фильтром по курсу). Задание попадает в банк само, когда вы впервые его выдаёте; задание, взятое из банка, новых оригиналов не добавляет. В «⋮» редактора — **«Сохранить в банк»**, а если оригинал уже есть — **«Обновить в банке»**: после подтверждения оригинал заменится этим заданием, уже выданные копии не изменятся. «Новое задание» в «Материалах» сразу создаёт задание банка: у него нет учеников и срока, «Готово» возвращает в «Материалы». На карточке — «Использовано N раз»; «⋮» → «Изменить», «Удалить…» (задания учеников, сделанные из оригинала, останутся). Взять задание из банка для урока — «Привязать» в карточке занятия (см. «Расписание и запросы»).',
      'Шаблоны — задания для повторного использования, вкладка «Задания» в «Материалах» (курс выбирается в списке слева). Задание становится шаблоном само, когда вы впервые его выдаёте; задание, взятое из шаблона, новых шаблонов не добавляет. В «⋮» редактора — **«Сохранить как шаблон»**, а если шаблон уже есть — **«Обновить шаблон»**: после подтверждения шаблон заменится этим заданием, уже выданные копии не изменятся. «Создать» → «Задание» в «Материалах» сразу создаёт шаблон (с курсом выбранного слева пункта): у него нет учеников и срока, «Готово» возвращает в «Материалы». На карточке — «Использовано N раз»; «⋮» → «Изменить», «Удалить…» (задания учеников, сделанные из шаблона, останутся). Взять шаблон для урока — «Привязать» в карточке занятия (см. «Расписание и запросы»).',
    ],
    [
      'schedule',
      'В карточке занятия — раздел «План урока». Пока плана нет, нажмите **«Составить»** — откроется редактор плана этого урока; курс подставится из курса ученика или группы. План сохраняется сам и сразу привязывается к уроку; «Готово» возвращает в расписание. **«Из банка»** — выберите план из банка и нажмите «Взять»: урок получит свою копию, оригинал в банке не изменится. У отменённого занятия нового плана не бывает.',
      'В карточке занятия — раздел «План урока». Пока плана нет, нажмите **«Составить»** — откроется редактор плана этого урока; курс подставится из курса ученика или группы. План сохраняется сам и сразу привязывается к уроку; «Готово» возвращает в расписание. **«Из шаблонов»** — выберите шаблон плана и нажмите «Взять»: урок получит свою копию, шаблон не изменится. У отменённого занятия нового плана не бывает.',
    ],
    [
      'schedule',
      'Когда план есть, в карточке видны его название, страницы учебников и видео. «Открыть» — редактор плана урока; «⋮» → **«Убрать из урока»** после подтверждения убирает план и удаляет копию этого урока (оригинал в банке остаётся). Ученики занятия и их родители видят план в своей карточке занятия: текст, страницы учебников и видео; расшифровку — только если вы её показываете. Подробнее о планах — в статье «Учебники».',
      'Когда план есть, в карточке видны его название, страницы учебников и видео. «Открыть» — редактор плана урока; «⋮» → **«Убрать из урока»** после подтверждения убирает план и удаляет копию этого урока (шаблон остаётся). Ученики занятия и их родители видят план в своей карточке занятия: текст, страницы учебников и видео; расшифровку — только если вы её показываете. Подробнее о планах — в статье «Учебники».',
    ],
    [
      'schedule',
      'В карточке занятия под планом — раздел «Домашнее задание»: привязанные к уроку задания с их состоянием («Не выдано», «Выдано», «На проверке»). **«Задать»** открывает редактор задания для этого урока: ученики занятия уже выбраны, курс взят из плана (или из курса ученика или группы), страницы учебников и видео плана уже добавлены — уберите лишнее, срок — к следующему занятию. Задание привязывается к уроку при первом сохранении. **«Привязать»** — выберите недавнее задание учеников занятия, которое ещё не привязано ни к одному уроку, или задание из банка: из банка ученикам занятия создаётся черновик-копия, его можно открыть, поправить и выдать. «⋮» → **«Отвязать»** убирает задание из урока, само задание остаётся. У отменённого занятия новых заданий не бывает.',
      'В карточке занятия под планом — раздел «Домашнее задание»: привязанные к уроку задания с их состоянием («Не выдано», «Выдано», «На проверке»). **«Задать»** открывает редактор задания для этого урока: ученики занятия уже выбраны, курс взят из плана (или из курса ученика или группы), страницы учебников и видео плана уже добавлены — уберите лишнее, срок — к следующему занятию. Задание привязывается к уроку при первом сохранении. **«Привязать»** — выберите недавнее задание учеников занятия, которое ещё не привязано ни к одному уроку, или шаблон задания: из шаблона ученикам занятия создаётся черновик-копия, его можно открыть, поправить и выдать. «⋮» → **«Отвязать»** убирает задание из урока, само задание остаётся. У отменённого занятия новых заданий не бывает.',
    ],
    [
      'textbooks',
      'Учебники — вкладка раздела «Материалы» (рядом вкладка «Доски», [Доски](/teacher/help/boards)): учебники, рабочие тетради и другие материалы, по одному файлу на каждый. Файл — PDF, Word (DOC, DOCX) или картинка, до 100 МБ.',
      'Учебники — вкладка раздела «Материалы» (рядом «Планы» и «Задания»; доски — отдельный пункт «Доски», [Доски](/teacher/help/boards)): учебники, рабочие тетради и другие материалы, по одному файлу на каждый. Файл — PDF, Word (DOC, DOCX) или картинка, до 100 МБ.\n\nСлева в «Материалах» — список: «Все материалы», ваши курсы, «Без курса» и «Доски», у каждого пункта — сколько в нём материалов. Справа — выбранный пункт: вкладки «Учебники · Планы · Задания» и одна строка с поиском, меню «Фильтр» и сортировкой. На телефоне это два экрана: нажмите пункт списка, стрелка «Назад» вернёт к списку.',
    ],
    [
      'textbooks',
      '1. «Создать» → «Учебник» (или «Материалы» → вкладка «Учебники» → «Новый учебник»).',
      '1. «Создать» → «Материал» (или «Материалы» → «Создать» → «Материал»: курс выбранного слева пункта подставится сам).',
    ],
    [
      'textbooks',
      '3. Выберите вид — «Учебник», «Рабочая тетрадь» или «Другое» — и **Курс** из списка (или «Без курса»). Курсы заводятся в окне «Курсы» (см. ниже).',
      '3. Выберите вид — «Учебник», «Рабочая тетрадь» или «Другое» — и **Курс** из списка (или «Без курса»). Курсы заводятся в списке «Материалов» (см. ниже).',
    ],
    [
      'textbooks',
      'Курс — программа вроде «Английский A2» или «ОГЭ математика». Им отмечают учебники, задания, учеников и группы. В «Материалах» под строкой поиска — чипы курсов «Все · <курсы> · Без курса»: они отбирают учебники, выбранный курс остаётся в адресе страницы. «⋮» рядом с чипами → **Курсы** (пока курсов нет — кнопка «Курсы»):',
      'Курс — программа вроде «Английский A2» или «ОГЭ математика». Им отмечают учебники, планы, задания, учеников и группы. Курсы стоят в списке «Материалов» слева: выберите курс — справа останутся его учебники, планы и задания; выбранный курс остаётся в адресе страницы.',
    ],
    [
      'textbooks',
      '- впишите название и нажмите «Добавить» — курс встанет в конец списка;\n- ✎ — переименовать (Enter сохраняет, Esc отменяет);\n- перетащите курс за ручку (или стрелками ↑ ↓ на ней) — в этом порядке идут чипы и списки;\n- 🗑 — удалить после подтверждения: учебники, задания, ученики и группы останутся, но без курса, а учебники «Ученикам курса» для них закроются.',
      '- **«+ Новый курс»** под курсами — впишите название и нажмите Enter: курс встанет в конец списка (Esc — передумать);\n- «⋮» курса → **«Переименовать»** (Enter сохраняет, Esc отменяет);\n- перетащите курс за ручку (или стрелками ↑ ↓ на ней) — в этом порядке курсы идут везде; на телефоне — «⋮» курса → «Выше» или «Ниже»;\n- «⋮» курса → **«Удалить…»** — после подтверждения: учебники, планы, задания, ученики и группы останутся, но без курса, а учебники «Ученикам курса» для них закроются.',
    ],
    [
      'textbooks',
      'Каждый учебник — карточка: сверху обложка (первая страница PDF или сама картинка; у файла Word обложки нет — там значок формата), под ней название, вид, курс и кому открыт. Фильтры — «Все», «Учебники», «Рабочие тетради», «Другое» и чипы курсов, поиск находит учебник по названию и курсу. Нажмите на название, чтобы открыть учебник в новой вкладке (PDF и картинки открываются в браузере, файл Word скачивается). В меню «⋮» карточки:',
      'Каждый учебник — карточка: сверху обложка (первая страница PDF или сама картинка; у файла Word обложки нет — там значок формата), под ней название, вид, курс и кому открыт. Меню «Фильтр» отбирает вид — «Все», «Учебники», «Рабочие тетради», «Другое», поиск находит учебник по названию и курсу. Нажмите на название, чтобы открыть учебник в новой вкладке (PDF и картинки открываются в браузере, файл Word скачивается). В меню «⋮» карточки:',
    ],
    [
      'textbooks',
      'Вкладка **«Планы»** «Материалов» — банк планов уроков: оригиналы, из которых урок получает свою копию. На карточке — название, курс и «Использовано N раз» (сколько уроков взяли копию). Чипы курсов и поиск работают и здесь.',
      'Вкладка **«Планы»** «Материалов» — шаблоны планов уроков: из шаблона урок получает свою копию. На карточке — название, курс и «Использовано N раз» (сколько уроков взяли копию). Курс из списка слева и поиск работают и здесь.',
    ],
    [
      'textbooks',
      '1. «Новый план» — откроется редактор плана: название, **Курс**, текст плана (Markdown, переключатель «Текст · Просмотр»).',
      '1. «Создать» → «План урока» — откроется редактор плана: название, **Курс** (курс выбранного слева пункта уже подставлен), текст плана (Markdown, переключатель «Текст · Просмотр»).',
    ],
    [
      'textbooks',
      'В меню «⋮» карточки: **Изменить** — открыть редактор; **Удалить…** — убрать план из банка после подтверждения (планы уроков, сделанные из него, останутся). Правка оригинала в банке не меняет копии на уроках.',
      'В меню «⋮» карточки: **Изменить** — открыть редактор; **Удалить…** — удалить шаблон после подтверждения (планы уроков, сделанные из него, останутся). Правка шаблона не меняет копии на уроках.',
    ],
    [
      'textbooks',
      'План урока составляют из карточки занятия («Составить» или «Из банка», см. «Расписание и запросы»). План, составленный для урока, попадает в банк сам при первом «Готово». В его редакторе в «⋮» — **«Сохранить в банк»** (оригинала ещё нет) или **«Обновить в банке»** (оригинал заменится этим планом, портал спросит подтверждение).',
      'План урока составляют из карточки занятия («Составить» или «Из шаблонов», см. «Расписание и запросы»). План, составленный для урока, становится шаблоном сам при первом «Готово». В его редакторе в «⋮» — **«Сохранить как шаблон»** (шаблона ещё нет) или **«Обновить шаблон»** (шаблон заменится этим планом, портал спросит подтверждение).',
    ],
  ],
  'teacher.en': [
    [
      'boards',
      'Open “Materials” → “Boards” to see your boards. Search by title, student or group, filter by “All”, “In the portal” or “External”, and change the sort order.',
      'Open “Materials” → “Boards” in the list on the left to see your boards. Search by title, student or group, pick “All”, “In the portal” or “External” in the Filter menu, and change the sort order.',
    ],
    [
      'boards',
      '1. Choose “Create” → “Board”, or “Materials” → “New board” on a phone.',
      '1. Choose “Create” → “Board”, or “Materials” → “Create” → “Board” on a phone.',
    ],
    ['homework', '## Assignment bank', '## Assignment templates'],
    [
      'homework',
      'The bank keeps assignment originals for reuse, on the Assignments tab of Materials (with the course filter). An assignment goes into the bank automatically the first time you set it; one taken from the bank adds no new original. In the editor’s “⋮” menu, choose **Save to bank**, or **Update in bank** when an original exists: after you confirm, the original is replaced with this assignment, and copies already set stay as they are. New assignment in Materials creates a bank assignment straight away: it has no students or due date, and Done takes you back to Materials. Each card shows how many times it was used; its “⋮” menu has Edit and Delete… (students’ assignments made from it stay). To use a bank assignment for a lesson, choose Link in the lesson’s details (see Schedule and requests).',
      'Templates are assignments kept for reuse, on the Assignments tab of Materials (choose a course in the list on the left). An assignment becomes a template automatically the first time you set it; one taken from a template adds no new template. In the editor’s “⋮” menu, choose **Save as template**, or **Update template** when one exists: after you confirm, the template is replaced with this assignment, and copies already set stay as they are. “Create” → “Assignment” in Materials creates a template straight away, with the course selected on the left: it has no students or due date, and Done takes you back to Materials. Each card shows how many times it was used; its “⋮” menu has Edit and Delete… (students’ assignments made from it stay). To use a template for a lesson, choose Link in the lesson’s details (see Schedule and requests).',
    ],
    [
      'schedule',
      'A lesson’s details have a Lesson plan section. With no plan yet, choose **Write** to open the editor of this lesson’s plan; the course is filled in from the student’s or group’s course. The plan saves itself and is attached to the lesson straight away; Done takes you back to the schedule. Choose **From bank**, pick a plan and choose Use: the lesson gets its own copy and the bank original stays as it is. A cancelled lesson cannot take a new plan.',
      'A lesson’s details have a Lesson plan section. With no plan yet, choose **Write** to open the editor of this lesson’s plan; the course is filled in from the student’s or group’s course. The plan saves itself and is attached to the lesson straight away; Done takes you back to the schedule. Choose **From templates**, pick a plan and choose Use: the lesson gets its own copy and the template stays as it is. A cancelled lesson cannot take a new plan.',
    ],
    [
      'schedule',
      'Once a lesson has a plan, its details show the title, the textbook pages and the videos. Open takes you to the plan editor. In the “⋮” menu, **Remove from lesson** removes the plan after you confirm and deletes this lesson’s copy; the bank original stays. Students in the lesson and their parents see the plan in their lesson details: the text, the textbook pages and the videos, with a transcript only when you show it. See Textbooks for more about plans.',
      'Once a lesson has a plan, its details show the title, the textbook pages and the videos. Open takes you to the plan editor. In the “⋮” menu, **Remove from lesson** removes the plan after you confirm and deletes this lesson’s copy; the template stays. Students in the lesson and their parents see the plan in their lesson details: the text, the textbook pages and the videos, with a transcript only when you show it. See Textbooks for more about plans.',
    ],
    [
      'schedule',
      'Below the plan, a lesson’s details have a Homework section listing the assignments linked to the lesson and their status (Not set, Set, To review). **Set** opens the assignment editor for this lesson: the lesson’s students are already chosen, the course comes from the plan (or from the student’s or group’s course), the plan’s textbook pages and videos are already added — remove what you don’t need — and the due date is the next lesson. The assignment is linked to the lesson when it is first saved. **Link** lets you pick a recent assignment of the lesson’s students that isn’t linked to any lesson yet, or an assignment from the bank: a bank assignment becomes a draft copy for the lesson’s students, which you can open, edit and set. In the “⋮” menu, **Unlink** takes the assignment off the lesson; the assignment itself stays. A cancelled lesson cannot take new homework.',
      'Below the plan, a lesson’s details have a Homework section listing the assignments linked to the lesson and their status (Not set, Set, To review). **Set** opens the assignment editor for this lesson: the lesson’s students are already chosen, the course comes from the plan (or from the student’s or group’s course), the plan’s textbook pages and videos are already added — remove what you don’t need — and the due date is the next lesson. The assignment is linked to the lesson when it is first saved. **Link** lets you pick a recent assignment of the lesson’s students that isn’t linked to any lesson yet, or an assignment template: a template becomes a draft copy for the lesson’s students, which you can open, edit and set. In the “⋮” menu, **Unlink** takes the assignment off the lesson; the assignment itself stays. A cancelled lesson cannot take new homework.',
    ],
    [
      'textbooks',
      '“Materials” → “Textbooks” stores textbooks, workbooks and other resources, with one file per entry. Supported files are PDF, Word (DOC or DOCX) and images, up to 100 MB.',
      '“Materials” → “Textbooks” stores textbooks, workbooks and other resources, with one file per entry. Supported files are PDF, Word (DOC or DOCX) and images, up to 100 MB.\n\nMaterials has a list on the left: All materials, your courses, No course and Boards, each with the number of items in it. The right side shows the selected item: the tabs “Textbooks · Plans · Assignments” and one row with the search, the Filter menu and the sort. On a phone these are two screens: select an item in the list, and the back arrow returns to it.',
    ],
    [
      'textbooks',
      '1. Choose “Create” → “Textbook”, or open the Textbooks tab and choose “New textbook”.',
      '1. Choose “Create” → “Material”, or “Create” → “Material” in Materials: the course selected on the left is filled in.',
    ],
    [
      'textbooks',
      '3. Choose Textbook, Workbook or Other, and pick a **Course** from the list, or “No course”. Courses are managed in the Courses dialog (see below).',
      '3. Choose Textbook, Workbook or Other, and pick a **Course** from the list, or “No course”. Courses are managed in the list of Materials (see below).',
    ],
    [
      'textbooks',
      'A course is a programme such as “English A2” or “GCSE Maths”. Textbooks, assignments, students and groups can be marked with one. Below the search field in Materials, the course chips “All · <courses> · No course” filter the textbooks; the chosen course stays in the page address. Choose ⋮ next to the chips → **Courses** (or the Courses button while there are none) to:',
      'A course is a programme such as “English A2” or “GCSE Maths”. Textbooks, plans, assignments, students and groups can be marked with one. Courses are listed on the left of Materials: select one to see only its textbooks, plans and assignments; the chosen course stays in the page address.',
    ],
    [
      'textbooks',
      '- add a course: type its name and choose “Add”; it goes to the end of the list;\n- rename it with ✎ (Enter saves, Esc cancels);\n- drag it by its handle, or use ↑ and ↓ on the handle, to set the order of the chips and lists;\n- delete it after confirming: its textbooks, assignments, students and groups stay without a course, and textbooks shared with its students close to them.',
      '- **+ New course** below the courses: type a name and press Enter; it goes to the end of the list (Esc cancels);\n- a course’s “⋮” → **Rename** (Enter saves, Esc cancels);\n- drag a course by its handle, or use ↑ and ↓ on the handle, to set the order used everywhere; on a phone, use the course’s “⋮” → Move up or Move down;\n- a course’s “⋮” → **Delete…**, after confirming: its textbooks, plans, assignments, students and groups stay without a course, and textbooks shared with its students close to them.',
    ],
    [
      'textbooks',
      'Search by title or course, filter by course and select a resource to open it. PDFs and images open in the browser; Word files download. The ⋮ menu provides:',
      'Search by title or course, pick a type in the Filter menu and select a resource to open it. PDFs and images open in the browser; Word files download. The ⋮ menu provides:',
    ],
    [
      'textbooks',
      'The **Plans** tab of Materials is the bank of lesson plans: the originals a lesson takes its own copy from. Each card shows the title, the course and how many times it was used. The course chips and the search work here too.',
      'The **Plans** tab of Materials holds lesson plan templates: a lesson takes its own copy of one. Each card shows the title, the course and how many times it was used. The course on the left and the search work here too.',
    ],
    [
      'textbooks',
      '1. Choose “New plan” to open the plan editor: a title, a **Course** and the plan text (Markdown, with “Text · Preview”).',
      '1. Choose “Create” → “Lesson plan” to open the plan editor: a title, a **Course** (the course selected on the left is filled in) and the plan text (Markdown, with “Text · Preview”).',
    ],
    [
      'textbooks',
      'The card’s “⋮” menu has **Edit**, which opens the editor, and **Delete…**, which removes the plan from the bank after you confirm (lesson plans made from it stay). Editing a bank original does not change the copies on lessons.',
      'The card’s “⋮” menu has **Edit**, which opens the editor, and **Delete…**, which deletes the template after you confirm (lesson plans made from it stay). Editing a template does not change the copies on lessons.',
    ],
    [
      'textbooks',
      'Lesson plans are made from a lesson’s details (Write or From bank; see Schedule and requests). A plan written for a lesson goes into the bank automatically the first time you choose Done. Its editor’s “⋮” menu has **Save to bank** (no original yet) or **Update in bank** (the original is replaced with this plan after you confirm).',
      'Lesson plans are made from a lesson’s details (Write or From templates; see Schedule and requests). A plan written for a lesson becomes a template automatically the first time you choose Done. Its editor’s “⋮” menu has **Save as template** (no template yet) or **Update template** (the template is replaced with this plan after you confirm).',
    ],
  ],
};

/** The lesson card by time with one-line rows for the plan and the homework (466.2). */
const LESSON_CARD: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      'В карточке занятия — раздел «План урока». Пока плана нет, нажмите **«Составить»** — откроется редактор плана этого урока; курс подставится из курса ученика или группы. План сохраняется сам и сразу привязывается к уроку; «Готово» возвращает в расписание. **«Из шаблонов»** — выберите шаблон плана и нажмите «Взять»: урок получит свою копию, шаблон не изменится. У отменённого занятия нового плана не бывает.\n\nКогда план есть, в карточке видны его название, страницы учебников и видео. «Открыть» — редактор плана урока; «⋮» → **«Убрать из урока»** после подтверждения убирает план и удаляет копию этого урока (шаблон остаётся). Ученики занятия и их родители видят план в своей карточке занятия: текст, страницы учебников и видео; расшифровку — только если вы её показываете. Подробнее о планах — в статье «Учебники».',
      'Карточка занятия меняется со временем. До начала урока сразу под временем и темой — план и домашнее задание; после начала сначала идут отметка и итоги урока, а под ними — домашнее задание и план. План и задание — по одной строке: «План: Present Simple», «ДЗ: 2 задания · 1 на проверке». Нажмите на строку, чтобы раскрыть её на месте, и ещё раз, чтобы свернуть.\n\nПока плана нет, в карточке — кнопка **«+ План»**. **«Составить»** откроет редактор плана этого урока; курс подставится из курса ученика или группы. План сохраняется сам и сразу привязывается к уроку; «Готово» возвращает в расписание. **«С ИИ»** (если включён ИИ-помощник) откроет тот же редактор с помощником. **«Из шаблонов»** — выберите шаблон плана и нажмите «Взять»: урок получит свою копию, шаблон не изменится. У отменённого занятия нового плана не бывает.\n\nРаскрытый план показывает текст, страницы учебников и видео. В меню «⋮» строки плана: **«Открыть в редакторе»** и **«Убрать из урока»** — после подтверждения план убирается и копия этого урока удаляется (шаблон остаётся). Ученики занятия и их родители видят план в своей карточке занятия той же строкой; раскрыв её, они видят текст, страницы учебников и видео; расшифровку — только если вы её показываете. Подробнее о планах — в статье «Учебники».',
    ],
    [
      'schedule',
      'В карточке занятия под планом — раздел «Домашнее задание»: привязанные к уроку задания с их состоянием («Не выдано», «Выдано», «На проверке»). **«Задать»** открывает редактор задания для этого урока: ученики занятия уже выбраны, курс взят из плана (или из курса ученика или группы), страницы учебников и видео плана уже добавлены — уберите лишнее, срок — к следующему занятию. Задание привязывается к уроку при первом сохранении. **«Привязать»** — выберите недавнее задание учеников занятия, которое ещё не привязано ни к одному уроку, или шаблон задания: из шаблона ученикам занятия создаётся черновик-копия, его можно открыть, поправить и выдать. «⋮» → **«Отвязать»** убирает задание из урока, само задание остаётся. У отменённого занятия новых заданий не бывает.',
      'Пока задания нет, в карточке — кнопка **«+ ДЗ»** с пунктами «Задать» и «Привязать». Когда задания есть, строка «ДЗ: …» говорит, сколько их и сколько работ ждёт проверки; раскрытая, она показывает привязанные к уроку задания с их состоянием («Не выдано», «Выдано», «На проверке») и кнопки «Задать» и «Привязать». **«Задать»** открывает редактор задания для этого урока: ученики занятия уже выбраны, курс взят из плана (или из курса ученика или группы), страницы учебников и видео плана уже добавлены — уберите лишнее, срок — к следующему занятию. Задание привязывается к уроку при первом сохранении. **«Привязать»** — выберите недавнее задание учеников занятия, которое ещё не привязано ни к одному уроку, или шаблон задания: из шаблона ученикам занятия создаётся черновик-копия, его можно открыть, поправить и выдать. «⋮» → **«Отвязать»** убирает задание из урока, само задание остаётся. У отменённого занятия новых заданий не бывает.',
    ],
    [
      'textbooks',
      'План урока составляют из карточки занятия («Составить» или «Из шаблонов», см. «Расписание и запросы»). План, составленный для урока, становится шаблоном сам при первом «Готово». В его редакторе в «⋮» — **«Сохранить как шаблон»** (шаблона ещё нет) или **«Обновить шаблон»** (шаблон заменится этим планом, портал спросит подтверждение).',
      'План урока составляют из карточки занятия («+ План» → «Составить» или «Из шаблонов», см. «Расписание и запросы»). План, составленный для урока, становится шаблоном сам при первом «Готово». В его редакторе в «⋮» — **«Сохранить как шаблон»** (шаблона ещё нет) или **«Обновить шаблон»** (шаблон заменится этим планом, портал спросит подтверждение).',
    ],
  ],
  'teacher.en': [
    [
      'schedule',
      'A lesson’s details have a Lesson plan section. With no plan yet, choose **Write** to open the editor of this lesson’s plan; the course is filled in from the student’s or group’s course. The plan saves itself and is attached to the lesson straight away; Done takes you back to the schedule. Choose **From templates**, pick a plan and choose Use: the lesson gets its own copy and the template stays as it is. A cancelled lesson cannot take a new plan.\n\nOnce a lesson has a plan, its details show the title, the textbook pages and the videos. Open takes you to the plan editor. In the “⋮” menu, **Remove from lesson** removes the plan after you confirm and deletes this lesson’s copy; the template stays. Students in the lesson and their parents see the plan in their lesson details: the text, the textbook pages and the videos, with a transcript only when you show it. See Textbooks for more about plans.',
      'Lesson details change with time. Before a lesson starts, the plan and the homework come straight after the time and the topic; once it has started, the outcome and the lesson summary come first, then the homework and the plan. The plan and the homework take one line each, such as “Plan: Present Simple” or “Homework: 2 assignments · 1 to review”. Select a line to expand it in place, and again to collapse it.\n\nWith no plan yet, the details show **+ Plan**. **Write** opens the editor of this lesson’s plan; the course is filled in from the student’s or group’s course. The plan saves itself and is attached to the lesson straight away; Done takes you back to the schedule. **With AI** (when the AI assistant is on) opens the same editor with the assistant. Choose **From templates**, pick a plan and choose Use: the lesson gets its own copy and the template stays as it is. A cancelled lesson cannot take a new plan.\n\nAn expanded plan shows its text, the textbook pages and the videos. The plan’s “⋮” menu has **Open in editor** and **Remove from lesson**, which removes the plan after you confirm and deletes this lesson’s copy; the template stays. Students in the lesson and their parents see the same line in their lesson details; when they expand it, they see the text, the textbook pages and the videos, with a transcript only when you show it. See Textbooks for more about plans.',
    ],
    [
      'schedule',
      'Below the plan, a lesson’s details have a Homework section listing the assignments linked to the lesson and their status (Not set, Set, To review). **Set** opens the assignment editor for this lesson: the lesson’s students are already chosen, the course comes from the plan (or from the student’s or group’s course), the plan’s textbook pages and videos are already added — remove what you don’t need — and the due date is the next lesson. The assignment is linked to the lesson when it is first saved. **Link** lets you pick a recent assignment of the lesson’s students that isn’t linked to any lesson yet, or an assignment template: a template becomes a draft copy for the lesson’s students, which you can open, edit and set. In the “⋮” menu, **Unlink** takes the assignment off the lesson; the assignment itself stays. A cancelled lesson cannot take new homework.',
      'With no homework yet, the details show **+ Homework** with Set and Link. Once there is homework, the “Homework: …” line says how many assignments there are and how many pieces of work are waiting for review; expanded, it lists the assignments linked to the lesson with their status (Not set, Set, To review) and the Set and Link buttons. **Set** opens the assignment editor for this lesson: the lesson’s students are already chosen, the course comes from the plan (or from the student’s or group’s course), the plan’s textbook pages and videos are already added — remove what you don’t need — and the due date is the next lesson. The assignment is linked to the lesson when it is first saved. **Link** lets you pick a recent assignment of the lesson’s students that isn’t linked to any lesson yet, or an assignment template: a template becomes a draft copy for the lesson’s students, which you can open, edit and set. In the “⋮” menu, **Unlink** takes the assignment off the lesson; the assignment itself stays. A cancelled lesson cannot take new homework.',
    ],
    [
      'textbooks',
      'Lesson plans are made from a lesson’s details (Write or From templates; see Schedule and requests). A plan written for a lesson becomes a template automatically the first time you choose Done. Its editor’s “⋮” menu has **Save as template** (no template yet) or **Update template** (the template is replaced with this plan after you confirm).',
      'Lesson plans are made from a lesson’s details (+ Plan, then Write or From templates; see Schedule and requests). A plan written for a lesson becomes a template automatically the first time you choose Done. Its editor’s “⋮” menu has **Save as template** (no template yet) or **Update template** (the template is replaced with this plan after you confirm).',
    ],
  ],
  'student.ru': [
    [
      'schedule',
      'Если учитель подготовил план занятия, он виден в карточке занятия в разделе «План урока»: текст плана, страницы учебников (их можно открыть или скачать) и видео с плеером. Расшифровку видео видно, только если учитель её показывает.',
      'Если учитель подготовил план занятия, в карточке занятия есть строка «План: …». Нажмите на неё — план раскроется: текст, страницы учебников (их можно открыть или скачать) и видео с плеером. Расшифровку видео видно, только если учитель её показывает.',
    ],
  ],
  'student.en': [
    [
      'schedule',
      'If your teacher has prepared a plan for a lesson, you’ll find it in the lesson details under Lesson plan: the plan text, the textbook pages (open or download them) and the videos with a player. A video transcript appears only when your teacher shows it.',
      'If your teacher has prepared a plan for a lesson, its details have a “Plan: …” line. Select it to expand the plan: the text, the textbook pages (open or download them) and the videos with a player. A video transcript appears only when your teacher shows it.',
    ],
  ],
};

/** «Прошли по плану» in the lesson summary (466.3): [topic, baseline, now] of the schedule articles. */
const BY_PLAN: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      'нажмите «Записать итоги» и отправьте текст.',
      'нажмите «Записать итоги» и отправьте текст.\n\nЕсли к уроку привязан план, поля «Что прошли» сразу не видно: в итогах стоит **«Прошли по плану»**, и ученики увидят именно это. Если что-то пошло иначе, нажмите **«Не всё по плану»** и запишите только отличия — ученик увидит «Прошли по плану» и их. «Черновик» в таком уроке пишет только отличия по вашим словам, а бот спрашивает, что прошло не по плану. Отправить итоги можно и без отличий.',
    ],
  ],
  'teacher.en': [
    [
      'schedule',
      'choose “Add summary” after recording a completed lesson.',
      'choose “Add summary” after recording a completed lesson.\n\nIf the lesson has a plan, the summary shows **“Covered as planned”** instead of the “What we covered” field, and that is what students see. If something was different, choose **“Not everything went to plan”** and note only the changes: students see “Covered as planned” followed by them. For these lessons, “Generate draft” writes only the changes from your notes, and the bot asks what didn’t go to plan. You can send the summary without any changes.',
    ],
  ],
  'student.ru': [
    [
      'schedule',
      'Тему уведомлений можно отключить в «Моём аккаунте».',
      'Тему уведомлений можно отключить в «Моём аккаунте». Если урок шёл по плану, там написано «Прошли по плану», а под «Не по плану» — что было иначе.',
    ],
  ],
  'student.en': [
    [
      'schedule',
      'You can turn off summary notifications in “My account”.',
      'You can turn off summary notifications in “My account”. If the lesson followed its plan, you will see “Covered as planned”, with anything different listed under “Changes to the plan”.',
    ],
  ],
};

/** Tabs «Предстоящие · История», the subscription in «Мой аккаунт» (471.2): [topic, baseline, now]. */
const SCHEDULE_TABS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'student.ru': [
    [
      'schedule',
      'Ближайшие занятия и ответы учителя на запросы доступны на этой же странице.',
      'На компьютере рядом с календарём две вкладки: «Предстоящие» — ближайшие занятия и ответы учителя на запросы, «История» — проведённые занятия. На телефоне те же вкладки — под повесткой.',
    ],
    ['schedule', 'в списке «История занятий»', 'на вкладке «История»'],
    ['schedule', 'Блок «Подписка на календарь»', '«Мой аккаунт» → «Подписка на календарь»'],
  ],
  'student.en': [
    [
      'schedule',
      'On a computer, upcoming lessons and “My requests” appear beside the calendar. On a phone, lesson details',
      'On a computer, two tabs sit beside the calendar: “Upcoming” has your next lessons and “My requests”, and “History” has your completed lessons. On a phone, the same tabs are below the agenda, and lesson details',
    ],
    [
      'schedule',
      'also listed in “Lesson history” on the',
      'also listed on the “History” tab of the',
    ],
    [
      'schedule',
      'In “Calendar subscription”, choose',
      'In “My account”, find “Calendar subscription”, choose',
    ],
  ],
};

/** One date style (487.5): [topic, baseline, now] of the homework article. */
const ONE_DATE_STYLE: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    ['homework', '«Отправлено на доработку 28.10»', '«Отправлено на доработку ср, 28 окт.»'],
  ],
  'teacher.en': [
    [
      'homework',
      '“Handed in today at 09:12”, “Accepted yesterday · grade 4”, “Sent back for revision on 28.10”',
      '“Handed in today, 09:12”, “Accepted yesterday · grade 4”, “Sent back for revision Wed 28 Oct”',
    ],
  ],
};

/** The AI «Черновик» of «Что прошли» is gone from the lesson card (488.1): [topic, baseline, now]. */
const NO_SUMMARY_DRAFT: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'schedule',
      'Если включён ИИ-помощник, «Черновик» составит «Что прошли» по теме, заданиям, привязанным к уроку, и вашим словам — это черновик, правьте его. ',
      '',
    ],
    ['ai', ', в итогах занятия — рядом с «Составить»', ''],
  ],
  'teacher.en': [
    [
      'schedule',
      'If AI is enabled, “Generate draft” uses the lesson topic, the assignments linked to the lesson and your notes to suggest a summary. Review it before you leave it. ',
      '',
    ],
    [
      'schedule',
      'For these lessons there is no “Generate draft”, and the bot asks',
      'The bot asks',
    ],
    ['ai', ', and next to “Generate draft” in a lesson summary', ''],
  ],
};

/** The frame tool is on the board's toolbar (488.6): [topic, baseline, now]. */
// 488.9: the label palette has fourteen colours
const MORE_COLOURS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [['students', '(десять цветов', '(четырнадцать цветов']],
  'teacher.en': [['students', 'Choose one of ten colours', 'Choose one of fourteen colours']],
};

/** No Обзор on the student's and the group's card, its summary in the header (488.10): [topic, baseline, now]. */
const NO_OVERVIEW: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'students',
      'метки: мессенджер (или «Без мессенджера»), аванс или долг. Рядом кнопки: **Итоги за период** (значок со списком, см. ниже), **Написать** — сообщение только этому ученику, **Оплата** — записать его оплату, **Занятие** — запланировать занятие с ним (тема по умолчанию подставится сама). Вкладка **Обзор** собирает главное: ближайшие занятия, открытые задания (каждое открывается по названию), баланс с последними операциями и «Связь» — подключённые мессенджеры (если ни одного, кнопка «Напомнить» пришлёт ученику ссылку на подключение) и ссылка на видеовстречу.',
      'метки: курс, «Без мессенджера» (если ученик не подключил ни одного), аванс или долг. За ними — самое срочное: ближайшее занятие («Занятие: Завтра, 15:00») и работы, которые ждут проверки («2 задания на проверке»); нажмите — откроется вкладка **Занятия** или **Задания**. Рядом кнопки: **Итоги за период** (значок со списком, см. ниже), **Написать** — сообщение только этому ученику, **Оплата** — записать его оплату, **Занятие** — запланировать занятие с ним (тема по умолчанию подставится сама). Карточка открывается на вкладке **Занятия**.',
    ],
    [
      'groups',
      '- **Обзор** — ближайшие занятия группы и ссылка на её комнату.\n- **Занятия** — все',
      '- **Занятия** (открываются первыми; ближайшее занятие видно и в шапке) — все',
    ],
  ],
  'teacher.en': [
    [
      'students',
      'The header shows the student’s name, when they joined, connected messaging apps and balance. “Message”, “Payment” and “Lesson” let you contact them, record a payment or schedule a lesson; the list icon opens their period summary.\n\n- **Overview:** upcoming lessons, outstanding assignments, recent transactions, messaging apps and the video meeting link. If no messaging app is connected, send a connection reminder.\n',
      'The header shows the student’s name, when they joined, their course, “No messaging app connected” if they have none, and their balance. Next to these are the next lesson (“Lesson: Tomorrow, 15:00”) and the work waiting for review (“2 to review”); select one to open the Lessons or Homework tab. “Message”, “Payment” and “Lesson” let you contact them, record a payment or schedule a lesson; the list icon opens their period summary. The details open on Lessons.\n\n',
    ],
    [
      'groups',
      '- **Overview:** upcoming lessons and the room link.\n- **Lessons:**',
      '- **Lessons** (opens first; the header shows the next lesson):',
    ],
  ],
};

/** Профиль in sections saved from the tab row, the tags on their own tab again (488.11, 488.11a): [topic, baseline, now]. */
const ONE_FORM: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'students',
      '3. Портал откроет карточку ученика на вкладке «Профиль» и покажет ссылку-приглашение. Скопируйте её и отправьте ученику. В «Профиле» допишите остальное: заметку, тему по умолчанию, цвет, цену занятия, видеовстречу.',
      '3. Портал откроет карточку ученика на вкладке «Профиль» и покажет ссылку-приглашение. Скопируйте её и отправьте ученику. В «Профиле» допишите остальное: заметку, тему по умолчанию, цвет, курс, цену занятия, видеовстречу.',
    ],
    [
      'students',
      'Вкладка **Профиль** — всё, что вы знаете об ученике, меняется прямо на ней; на широком экране карточки стоят в две колонки. «Данные ученика»: имя, почта, телефон, заметка (видна только вам); «Занятия»: тема по умолчанию и цвет. В каждой из них поменяйте поля и нажмите её «Сохранить» («Отмена» вернёт сохранённое). Дальше — **Курс** (текущий курс ученика, сохраняется сразу после выбора, [Учебники](/teacher/help/textbooks); он же — чип в шапке карточки), цена занятия (своя «Сохранить»), **видеовстреча** (действия в ней сохраняются сразу, [Видеовстречи](/teacher/help/meetings)) и «Вход в кабинет»: логин (его ученик выбирает сам, поэтому он только для просмотра), до какого дня действует ссылка и кнопка новой ссылки — «Новое приглашение» или «Сбросить пароль». Между видеовстречей и входом — карточка **«Родители»** (см. ниже).',
      'Вкладка **Профиль** — разделы, как в настройках; на широком экране они стоят в две колонки. «Контакты» (имя, почта, телефон), «Занятия» (тема по умолчанию, **курс** — текущий курс ученика, [Учебники](/teacher/help/textbooks); он же — чип в шапке карточки — и цвет) и «Заметка» (её видите только вы) сохраняются вместе: как только вы что-то в них поменяли, в строке вкладок справа появляются **Отмена** и **Сохранить**, а у вкладки «Профиль» — точка. «Сохранить» сохраняет всё сразу, «Отмена» возвращает сохранённое. Если сохранить не удалось, над разделами будет причина, а введённое останется — нажмите «Сохранить» ещё раз. Если уйти с вкладки или со страницы, не сохранив, портал спросит «Отменить изменения?».\n\nОстальные разделы сохраняются сразу: цена занятия (своя «Сохранить»), **«Связь»** — мессенджеры ученика и **видеовстреча** ([Видеовстречи](/teacher/help/meetings)), **«Родители»** (см. ниже) и «Вход в кабинет»: логин (его ученик выбирает сам, поэтому он только для просмотра), до какого дня действует ссылка и кнопка новой ссылки — «Новое приглашение» или «Сбросить пароль».',
    ],
    [
      'students',
      'На вкладке «Профиль» выберите **Цвет** из списка (четырнадцать цветов или «Без цвета»). Он помогает находить ученика в списках и расписании. Цвет видите только вы.',
      'На вкладке «Профиль» выберите **Цвет** из списка (четырнадцать цветов или «Без цвета») и нажмите «Сохранить». Он помогает находить ученика в списках и расписании. Цвет видите только вы.',
    ],
    [
      'groups',
      '- **Профиль** — название, тема по умолчанию и цвет («Сохранить» под полями), **курс** группы (сохраняется сразу, виден чипом в шапке; участникам открыты учебники «Ученикам курса»), цена занятия для каждого участника и видеовстреча.',
      '- **Профиль** — разделы «Группа» (название) и «Занятия» (тема по умолчанию, **курс** группы — виден чипом в шапке, участникам открыты учебники «Ученикам курса» — и цвет). Пока есть изменения, в строке вкладок справа видны «Отмена» и «Сохранить»; уйти, не сохранив, портал не даст без вопроса. Рядом — цена занятия для каждого участника и видеовстреча, они сохраняются сразу.',
    ],
  ],
  'teacher.en': [
    [
      'students',
      '- **Profile:** cards in two columns on a wide screen. “Student details” holds the name, email, phone and private note; “Lessons” holds the default topic and colour. Each of them has its own Save button. **Course** is the student’s current course: it saves as soon as you choose it and appears as a chip in the card header (see [Textbooks](/teacher/help/textbooks)). The lesson price has its own Save button; video meeting changes apply immediately. “Parents” lists the student’s parents (see below). “Portal access” shows the read-only username and invitation or reset link details.',
      '- **Profile:** sections laid out as in Settings, in two columns on a wide screen. “Contacts” (name, email, phone), “Lessons” (default topic, **course** — the student’s current course, shown as a chip in the card header; see [Textbooks](/teacher/help/textbooks) — and colour) and “Note” (only you see it) are saved together: once you change something there, Cancel and **Save** appear at the right end of the tab bar and a dot marks the Profile tab. Save saves everything at once, Cancel brings back the saved details. If saving fails, the reason appears above the sections and what you entered stays, so you can choose Save again. Leaving the tab or the page without saving asks “Discard changes?”. The other sections apply immediately: the lesson price (with its own Save button), “Contact” (the student’s messaging apps and video meeting), “Parents” (see below) and “Portal access” with the read-only username and invitation or reset link details.',
    ],
    [
      'students',
      'Choose one of fourteen colours, or “No colour”, on the Profile tab. The colour marks avatars, calendar lessons and selection chips throughout your view of the portal. Students do not see it.',
      'Choose one of fourteen colours, or “No colour”, on the Profile tab and choose Save. The colour marks avatars, calendar lessons and selection chips throughout your view of the portal. Students do not see it.',
    ],
    [
      'groups',
      '- **Profile:** name, default topic, colour, the group’s **course** (saved as soon as you choose it and shown as a chip in the header; members see textbooks shared with students of the course), price per member and video meeting link.',
      '- **Profile:** sections “Group” (the name) and “Lessons” (default topic, the group’s **course** — shown as a chip in the header; members see textbooks shared with students of the course — and colour). While there are changes, Cancel and Save appear at the right end of the tab bar; leaving without saving asks first. Beside them, the price per member and the video meeting link apply immediately.',
    ],
  ],
};

/** Google Calendar and the subscription link in one card «Занятия в вашем календаре» (489.4): [topic, baseline, now]. */
const CALENDAR_CARD: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'calendars',
      '## Подписка на календарь (любой календарь)\n\n«Настройки» → «Занятия» → «Подписка на календарь» → «Получить ссылку».',
      '«Настройки» → «Занятия» → «Занятия в вашем календаре» — два способа. Google Календарь: занятия появляются сразу, переносы и отмены приходят следом. Ссылка-подписка: подходит для любого календаря — Apple, Outlook, на телефоне, но календарь забирает изменения с задержкой.\n\n## Ссылка-подписка (любой календарь)\n\nВ карточке «Занятия в вашем календаре» → «Ссылка-подписка» → «Получить ссылку».',
    ],
    [
      'calendars',
      '«Настройки» → «Занятия» → «Google Календарь» → «Подключить Google».',
      'В карточке «Занятия в вашем календаре» → «Google Календарь» → «Подключить Google».',
    ],
    [
      'settings',
      '«Google Календарь» и «Подписка на календарь» ([Календари](/teacher/help/calendars)).',
      '«Занятия в вашем календаре» — Google Календарь или ссылка-подписка ([Календари](/teacher/help/calendars)).',
    ],
  ],
  'teacher.en': [
    [
      'calendars',
      '## Calendar subscriptions\n\nOpen “Settings” → “Lessons” → “Calendar subscription” and choose “Get subscription link”.',
      'Open “Settings” → “Lessons” → “Lessons in your calendar”. It offers two ways. Google Calendar: lessons appear at once, and moves and cancellations follow. Subscription link: works in any calendar — Apple, Outlook, on your phone — but the calendar fetches changes with a delay.\n\n## Subscription link\n\nIn the “Lessons in your calendar” card, under “Subscription link”, choose “Get subscription link”.',
    ],
    [
      'calendars',
      'Open “Settings” → “Lessons” → “Google Calendar” and click “Connect Google”.',
      'In the “Lessons in your calendar” card, under “Google Calendar”, click “Connect Google”.',
    ],
    [
      'settings',
      'meetings), Google Calendar and the calendar subscription (see',
      'meetings), and “Lessons in your calendar” — Google Calendar or a subscription link (see',
    ],
  ],
};

/** The video meeting of «Связь» is one row (489.6): [topic, baseline, now]. */
const VIDEO_ROW: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'meetings',
      '«Ученики» → ученик → вкладка «Профиль» его карточки → «Видеовстреча»; у группы — так же, вкладка «Профиль» её карточки. Действия в этом блоке сохраняются сразу',
      '«Ученики» → ученик → вкладка «Профиль» его карточки → карточка «Связь», строка видеовстречи; у группы — вкладка «Профиль» её карточки → «Видеовстреча». Действия в этом блоке сохраняются сразу',
    ],
    [
      'meetings',
      'Создайте встречу в Телемосте, Zoom или другом сервисе, вставьте ссылку и нажмите «Добавить ссылку».',
      'Создайте встречу в Телемосте, Zoom или другом сервисе, нажмите «Своя ссылка», вставьте ссылку и нажмите «Добавить ссылку». Пока ссылка задана, в строке стоит адрес сервиса, а под ней — поле со ссылкой: там её можно скопировать, заменить или удалить.',
    ],
    [
      'calls',
      'вкладка «Профиль» → «Видеовстреча» (у группы — так же, на вкладке «Профиль» её карточки).',
      'вкладка «Профиль» → «Связь» (у группы — карточка «Видеовстреча» на вкладке «Профиль»).',
    ],
  ],
  'teacher.en': [
    [
      'meetings',
      'then open “Profile” → “Video meeting”. Create a meeting in your video service, paste its link and choose “Add link”.',
      'then open “Profile”: a student’s video meeting is a row of the “Contact” card, a group’s is the “Video meeting” card. Create a meeting in your video service, choose “Own link”, paste its link and choose “Add link”. While a link is set, the row shows the service’s address and the link field stays below it, where you can copy, replace or remove the link.',
    ],
    [
      'calls',
      'remove it from the student or group’s Profile tab under “Video meeting”.',
      'remove it on the student’s Profile tab under “Contact” (for a group, under “Video meeting”).',
    ],
  ],
};

const FRAME_TOOL: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'boards',
      'Пока загружаются картинки, можно продолжать рисовать.',
      'Пока загружаются картинки, можно продолжать рисовать.\n\nРамка — на панели инструментов рядом с фигурами (клавиша F): обведите ею часть доски, чтобы собрать фигуры в группу с названием.',
    ],
  ],
  'teacher.en': [
    [
      'boards',
      'Images load gradually so you can start drawing immediately.',
      'Images load gradually so you can start drawing immediately.\n\nThe frame is on the toolbar next to the shapes (key F): draw it around part of the board to gather shapes into a titled group.',
    ],
  ],
};

const HIDDEN_CANCELLED: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'billing',
      'остальные — по кнопке «Показать ещё».',
      'остальные — по кнопке «Показать ещё». Снятые начисления в истории не видны: они не влияли на баланс. Аннулированные оплаты остаются в истории всегда; ученик и родитель снятых начислений не видят.',
    ],
    [
      'billing',
      'пропуск без списания — «0 ₽». Кнопки',
      'аннулированная оплата — «0 ₽»; занятия, отменённые повторной отметкой, нигде не показываются: на баланс они не влияли. Кнопки',
    ],
    ['billing', ' «Все в Учениках» открывает список учеников.', ''],
  ],
  'teacher.en': [
    [
      'billing',
      'choose “Show more” for older entries.',
      'choose “Show more” for older entries. Removed charges never changed the balance, so the history hides them. Voided payments always stay. Students and parents never see removed charges.',
    ],
    [
      'billing',
      '; an excused absence has no charge. Filter by',
      '. Lessons cancelled by a re-marked outcome are never shown. Filter by',
    ],
    ['billing', ', or choose “View all students”', ''],
  ],
};

/** 495.1: textbooks have no 100 MB size limit. */
const UNLIMITED_TEXTBOOKS: Readonly<
  Record<string, readonly (readonly [string, string, string])[]>
> = {
  'teacher.ru': [
    [
      'textbooks',
      'Файл — PDF, Word (DOC, DOCX) или картинка, до 100 МБ.',
      'Файл — PDF, Word (DOC, DOCX) или картинка.',
    ],
  ],
  'teacher.en': [
    [
      'textbooks',
      'Supported files are PDF, Word (DOC or DOCX) and images, up to 100 MB.',
      'Supported files are PDF, Word (DOC or DOCX) and images.',
    ],
  ],
};

/** 498.3: teacher PDF viewer, visual page picker and live board insert. */
const PDF_VIEWER_498: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'textbooks',
      'Нажмите на название, чтобы открыть учебник в новой вкладке (PDF и картинки открываются в браузере, файл Word скачивается).',
      'Нажмите на название или карточку, чтобы открыть учебник: PDF открывается прямо во встроенном просмотрщике портала, картинка — в новой вкладке, а файл Word скачивается.',
    ],
    [
      'textbooks',
      'У PDF впишите страницы, например «12-14» (не больше 30 за раз); картинка переносится целиком. Выберите доску: из вкладки «Учебники» доступна любая, из задания — доски его учеников. Доска откроется в новой вкладке.',
      'У PDF впишите страницы, например «12-14» (не больше 30 за раз), или нажмите **«Выбрать визуально»**, чтобы отметить нужные страницы по миниатюрам (диапазон удобно выделять с удерживанием Shift); картинка переносится целиком. Выберите доску: из вкладки «Учебники» доступна любая, из задания — доски его учеников. Если выбранная доска портала уже открыта в другой вкладке, страницы появятся на ней сразу; иначе доска откроется в новой вкладке.',
    ],
    [
      'textbooks',
      'Ученик видит открытые ему учебники в своём разделе «Материалы» и может их скачать.\n\n## Планы уроков',
      `Ученик видит открытые ему учебники в своём разделе «Материалы» и может их скачать.

## Встроенный просмотр PDF

Учитель открывает любой PDF-учебник прямо в портале — из списка учебников, плана урока или задания (со страницы задания и плана учебник сразу открывается на первой привязанной странице). Просмотрщик работает в непрерывной вертикальной прокрутке; нужную страницу можно открыть по номеру вверху или стрелками. Масштаб меняется кнопками в панели, колесом мыши с Ctrl (на Mac — Cmd) и клавишами Ctrl+Plus, Ctrl+Minus, Ctrl+0, есть подгонка по ширине.

- **Поиск по документу** — нажмите значок лупы или Ctrl+F (на Mac — Cmd+F): портал найдёт все совпадения в учебнике и подсветит их; Enter и Shift+Enter переходят к следующему и предыдущему совпадению.
- **Текст и фрагмент** — переключатель вверху выбирает режим:
  - **Текст** — выделяйте и копируйте текст прямо со страниц учебника;
  - **Фрагмент** — обведите прямоугольную область на странице, чтобы вырезать картинку. В панели под рамкой нажмите **«На доску»** (фрагмент вставится картинкой на открытую или новую доску портала, а для внешней доски скопируется в буфер обмена) или **«Копировать»** (копирует картинку в буфер обмена; копирование картинок работает по HTTPS).
- **Миниатюры, сетка страниц и выбор** — боковую панель миниатюр слева можно скрывать и раскрывать, а кнопка сетки открывает все страницы сразу. Отмечайте галочками нужные страницы (с Shift выбирается весь диапазон): внизу появится панель **«Выбрано: с. …»** с кнопками **«На доску»**, **«Создать задание»** (открывает редактор нового задания с уже подставленным учебником и выбранными страницами) и **«Сбросить»**.

Кнопка со стрелкой в правом верхнем углу скачивает исходный PDF-файл целиком.

## Планы уроков`,
    ],
    [
      'textbooks',
      '2. **Учебники** — «Добавить учебник», выберите учебник и страницы (пусто — весь учебник). Если у плана есть курс, предлагаются только учебники этого курса. ✎ меняет страницы, ✕ убирает учебник; до 20 учебников.',
      '2. **Учебники** — «Добавить учебник», выберите учебник и впишите страницы (пусто — весь учебник) или нажмите **«Выбрать визуально»**, чтобы отметить страницы по миниатюрам. Если у плана есть курс, предлагаются только учебники этого курса. Нажмите на название PDF-учебника, чтобы открыть его во встроенном просмотрщике в новой вкладке (на первой привязанной странице). Кнопка сетки в строке учебника сразу открывает визуальный выбор страниц, ✎ меняет страницы текстом, ✕ убирает учебник; до 20 учебников.',
    ],
    [
      'boards',
      'Кнопка «На доску» есть на странице задания, в редакторе задания и при проверке работы. Выберите доску в списке (в нём есть поиск по названию) — из задания предлагаются только доски его учеников и их групп — и способ:',
      'Кнопка «На доску» есть на странице задания, в редакторе задания, при проверке работы, в карточке учебника и во встроенном просмотрщике PDF. Выберите доску в списке (в нём есть поиск по названию) — из задания предлагаются только доски его учеников и их групп — и способ:',
    ],
    [
      'boards',
      'Доска Excalidraw откроется в новой вкладке с материалом задания: текстом, картинками из файлов и страницами привязанных учебников. Файлы PDF и Word останутся в задании.',
      'Если выбранная доска портала уже открыта в другой вкладке браузера, материал появится на ней сразу без открытия новой вкладки; иначе доска откроется в новой вкладке. Задание встаёт во фрейм с названием и датой, а за ним — картинки из файлов и страницы привязанных учебников. Файлы PDF и Word остаются в задании.',
    ],
    [
      'boards',
      'Страницы учебника тоже можно перенести на доску — из вкладки «Учебники» или из учебника задания ([Учебники](/teacher/help/textbooks)): они встанут в ряд во фрейме. Такие страницы принимает только доска Excalidraw.',
      'Страницы учебника и вырезанные прямоугольные фрагменты страниц тоже можно перенести на доску — из вкладки «Учебники», из учебника задания или прямо из встроенного просмотрщика PDF ([Учебники](/teacher/help/textbooks)). Страницы встают в ряд во фрейме (их принимает только доска портала), а вырезанный фрагмент вставляется картинкой — на доску портала сразу, а для внешней доски копируется картинкой в буфер обмена.',
    ],
    [
      'homework',
      'нажмите на название, чтобы открыть учебник или файл (PDF и картинки — в новой вкладке).',
      'нажмите на название, чтобы открыть файл или учебник (PDF-учебник откроется во встроенном просмотрщике в новой вкладке на первой привязанной странице, картинки и прикреплённые файлы PDF — в новой вкладке).',
    ],
    [
      'homework',
      '«Выдать и поместить на доску» сначала выдаёт задание, а затем предлагает доску его учеников: текст, картинки и страницы учебников встанут на неё во фрейме. Портал запомнит доску',
      '«Выдать и поместить на доску» сначала выдаёт задание, а затем предлагает доску его учеников: текст, картинки и страницы учебников встанут на неё во фрейме (если доска уже открыта в другой вкладке, материал появится на ней сразу; иначе доска откроется в новой вкладке). Портал запомнит доску',
    ],
    [
      'homework',
      'название открывает файл или учебник в новой вкладке, кнопка со стрелкой скачивает файл.',
      'нажатие на название PDF-учебника открывает его во встроенном просмотрщике на первой привязанной странице, картинки и прикреплённые файлы открываются в новой вкладке, а кнопка со стрелкой скачивает файл.',
    ],
    [
      'homework',
      'В редакторе задания (кнопка «Изменить» на странице задания) нажмите «Учебник» под «Материалами», выберите учебник из раздела «Учебники» ([Учебники](/teacher/help/textbooks)) и впишите страницы — например, «12-14, 20». Пустое поле — весь учебник. Ученик увидит учебник в задании и скачает только эти страницы (у файла Word — весь файл, а страницы будут подсказкой), даже если сам учебник ему не открыт. Карандаш в строке меняет страницы, крестик — убирает учебник из задания; привязанные страницы можно перенести на доску кнопкой «На доску» в меню «⋮» страницы задания ([Учебники](/teacher/help/textbooks)).',
      'В редакторе задания (кнопка «Изменить» на странице задания) нажмите «Учебник» под «Материалами», выберите учебник из раздела «Учебники» ([Учебники](/teacher/help/textbooks)) и впишите страницы — например, «12-14, 20» — или нажмите **«Выбрать визуально»**, чтобы отметить их по миниатюрам (с удерживанием Shift выбирается диапазон). Пустое поле — весь учебник. Новое задание можно начать и прямо из просмотрщика PDF: выберите нужные страницы и нажмите «Создать задание» — редактор откроется с уже подставленным учебником и страницами. Ученик увидит учебник в задании и скачает только эти страницы (у файла Word — весь файл, а страницы будут подсказкой), даже если сам учебник ему не открыт. Карандаш в строке меняет страницы, крестик — убирает учебник из задания; привязанные страницы можно перенести на доску кнопкой «На доску» в строке учебника или в меню «⋮» страницы задания ([Учебники](/teacher/help/textbooks)).',
    ],
  ],
  'teacher.en': [
    [
      'textbooks',
      'select a resource to open it. PDFs and images open in the browser; Word files download.',
      'select a resource to open it: PDFs open in the portal’s built-in viewer, images open in a new tab, and Word files download.',
    ],
    [
      'textbooks',
      '- **Add to board:** place PDF pages or an image on an Excalidraw board. Enter a range such as 12-14, up to 30 pages at once. Pages appear in a frame to the right of existing content; move the frame to move them together. Word documents cannot be added this way. From an assignment, only its students’ boards are offered; from Textbooks, you can choose any board.',
      '- **Add to board:** place PDF pages or an image on a portal board. Enter a range such as 12-14 (up to 30 pages at once) or choose **Pick visually** to select pages from thumbnails (hold Shift to select a range). Pages appear in a framed row to the right of existing content — straight away if that portal board is already open in another tab, or in a new tab otherwise; move the frame to move them together. Word documents cannot be added this way. From an assignment, only its students’ boards are offered; from Textbooks, you can choose any board.',
    ],
    [
      'textbooks',
      'For assignment-specific page access, see [Homework](/teacher/help/homework).\n\n## Lesson plans',
      `For assignment-specific page access, see [Homework](/teacher/help/homework).

## Built-in PDF viewer

Teachers open any PDF textbook inside the portal — from Textbooks, a lesson plan or an assignment (from an assignment or plan, it opens straight at the first attached page). The viewer scrolls continuously across pages; jump to a page using the header box or the arrows, and zoom with the toolbar buttons, Ctrl + scroll wheel (Cmd on a Mac), Ctrl+Plus/Ctrl+Minus/Ctrl+0 or fit to width.

- **Search inside the PDF:** choose the magnifying glass or press Ctrl+F (Cmd+F on a Mac) to highlight matches across the whole document, then press Enter or Shift+Enter to step through them.
- **Text and area tools:** switch between the two modes in the top bar:
  - **Text:** select and copy text straight from the PDF pages;
  - **Area:** drag a rectangle over a page to crop it as an image, then choose **Add to board** (adds the PNG snippet to an open or new portal board, or copies it to the clipboard for an external board) or **Copy** to put the image on the clipboard (copying images requires HTTPS).
- **Thumbnails, page grid and page actions:** toggle the thumbnail rail on the left or switch to the full-screen **Page grid**. Tick pages (or hold Shift and click to select a range) to open the floating bar at the bottom with **Add to board**, **Create assignment** (opens the new assignment editor with this textbook and those pages already filled in) and **Clear**.

The download button in the top-right corner saves the full original PDF.

## Lesson plans`,
    ],
    [
      'textbooks',
      '2. **Textbooks**: choose “Attach a textbook”, then the textbook and its pages (leave blank for the whole textbook). When the plan has a course, only that course’s textbooks are offered. ✎ changes the pages, ✕ removes the textbook; up to 20 textbooks.',
      '2. **Textbooks**: choose “Attach a textbook”, then pick the textbook and enter its pages (leave blank for the whole textbook) or choose **Pick visually** to select pages from thumbnails. When the plan has a course, only that course’s textbooks are offered. Select an attached PDF’s title to open it in the built-in viewer in a new tab (at its first attached page). On an attached PDF row, the grid icon opens the visual page picker, ✎ changes the pages by typing, and ✕ removes the textbook; up to 20 textbooks.',
    ],
    [
      'boards',
      'Choose “Add to board” from an assignment, its editor or a submission review. Search for a board and choose “Text” for editable text or “Image” for a fixed rendering, useful for formulae and tables. Assignments offer boards shared with their students or groups.',
      'Choose “Add to board” from an assignment, its editor, a submission review, a textbook card or the built-in PDF viewer. Search for a board and, for text materials, choose “Text” for editable text or “Image” for a fixed rendering, useful for formulae and tables. Assignments offer boards shared with their students or groups.',
    ],
    [
      'boards',
      'Excalidraw boards open in a new tab with the material already added.',
      'If the chosen portal board is already open in another browser tab, the material appears on it straight away without opening a new tab; otherwise, the board opens in a new tab.',
    ],
    [
      'boards',
      'You can also add [textbook pages](/teacher/help/textbooks) from Materials or an attached textbook. Pages are arranged in a framed row on an Excalidraw board.',
      'You can also add [textbook pages](/teacher/help/textbooks) from Materials, an attached textbook or the built-in PDF viewer (arranged in a framed row on a portal board), or crop a rectangular area in the PDF viewer and send it as an image — straight onto a portal board, or copied to the clipboard for an external board.',
    ],
    [
      'homework',
      'Select a name to open it (PDFs and images open in a new tab).',
      'Select a name to open it (a PDF textbook opens in the built-in viewer in a new tab at its first attached page; images and attached PDF files open in a new tab).',
    ],
    [
      'homework',
      '“Assign and add to board” creates the assignment, then lets you place its text, images and textbook pages on a board.',
      '“Assign and add to board” creates the assignment, then lets you place its text, images and textbook pages on a board (straight away if that board is already open in another tab, or in a new tab otherwise).',
    ],
    [
      'homework',
      'Select a name to open a file or textbook in a new tab, or use the arrow button to download a file.',
      'Selecting a PDF textbook opens it in the built-in viewer at its first attached page; images and attached files open in a new tab, and the arrow button downloads a file.',
    ],
    [
      'homework',
      'In the assignment editor (“Edit” on the assignment page), choose “Textbook” under Materials to select a resource and pages, such as 12-14, 20. Leave pages blank for the whole textbook. Students can access the assigned pages even if the full textbook is not shared with them. Word documents are downloaded in full, with page numbers provided for reference. The pencil changes the pages; the cross removes the attachment. See [Textbooks](/teacher/help/textbooks).',
      'In the assignment editor (“Edit” on the assignment page), choose “Textbook” under Materials to select a resource and enter pages such as 12-14, 20, or choose **Pick visually** to select pages from thumbnails (Shift-click for a range). Leave pages blank for the whole textbook. You can also start an assignment straight from the PDF viewer: select pages and choose “Create assignment” to open the editor with that textbook and those pages filled in. Students can access the assigned pages even if the full textbook is not shared with them. Word documents are downloaded in full, with page numbers provided for reference. The pencil changes the pages, the cross removes the attachment, and the board button on a textbook row (or “Add to board” in the assignment’s “⋮” menu) sends the bound pages to a board. See [Textbooks](/teacher/help/textbooks).',
    ],
  ],
};

/** 500.3: audio/video playback in Materials/plans/homework and board links & embeds (499–500). */
const BOARD_MEDIA_500: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  'teacher.ru': [
    [
      'textbooks',
      'учебники, рабочие тетради и другие материалы, по одному файлу на каждый. Файл — PDF, Word (DOC, DOCX) или картинка.',
      'учебники, рабочие тетради, аудио, видео и другие материалы, по одному файлу на каждый. Файл — PDF, Word (DOC, DOCX), картинка, аудио (MP3, WAV, OGG, WebM, M4A, AAC, FLAC и др.) или видео (MP4, WebM, MOV, M4V и др.).',
    ],
    [
      'textbooks',
      '3. Выберите вид — «Учебник», «Рабочая тетрадь» или «Другое» — и **Курс** из списка (или «Без курса»). Курсы заводятся в списке «Материалов» (см. ниже).\n4. Число страниц у PDF портал посчитает сам, у картинки — одна страница. У файла Word укажите число страниц сами (можно не указывать).',
      '3. Выберите вид — «Учебник», «Рабочая тетрадь», «Аудио», «Видео» или «Другое» (для аудио и видео вид подставляется сам по выбранному файлу) — и **Курс** из списка (или «Без курса»). Курсы заводятся в списке «Материалов» (см. ниже).\n4. Число страниц у PDF портал посчитает сам, у картинки — одна страница, у аудио и видео страниц нет. У файла Word укажите число страниц сами (можно не указывать).',
    ],
    [
      'textbooks',
      `Каждый учебник — карточка: сверху обложка (первая страница PDF или сама картинка; у файла Word обложки нет — там значок формата), под ней название, вид, курс и кому открыт. Меню «Фильтр» отбирает вид — «Все», «Учебники», «Рабочие тетради», «Другое», поиск находит учебник по названию и курсу. Нажмите на название или карточку, чтобы открыть учебник: PDF открывается прямо во встроенном просмотрщике портала, картинка — в новой вкладке, а файл Word скачивается. В меню «⋮» карточки:

- **Скачать** — файл учебника;
- **Изменить** — вид, название, курс, страницы Word, учеников, группы и «Учеников курса»;
- **На доску** — перенесите страницы учебника картинками на доску Excalidraw. У PDF впишите страницы, например «12-14» (не больше 30 за раз), или нажмите **«Выбрать визуально»**, чтобы отметить нужные страницы по миниатюрам (диапазон удобно выделять с удерживанием Shift); картинка переносится целиком. Выберите доску: из вкладки «Учебники» доступна любая, из задания — доски его учеников. Если выбранная доска портала уже открыта в другой вкладке, страницы появятся на ней сразу; иначе доска откроется в новой вкладке. Страницы можно перемещать вместе и рисовать поверх них. Файл Word на доску не переносится;`,
      `Каждый учебник — карточка: сверху обложка (первая страница PDF или сама картинка; у Word, аудио и видео обложки нет — там значок формата), под ней название, вид, курс и кому открыт. Меню «Фильтр» отбирает вид — «Все», «Учебники», «Рабочие тетради», «Аудио», «Видео», «Другое», поиск находит учебник по названию и курсу. Нажмите на название или карточку, чтобы открыть материал: PDF открывается прямо во встроенном просмотрщике портала, аудио и видео играют во встроенном плеере, картинка открывается в новой вкладке, а файл Word скачивается. В меню «⋮» карточки:

- **Скачать** — файл материала;
- **Изменить** — вид, название, курс, страницы Word, учеников, группы и «Учеников курса»;
- **На доску** — перенесите страницы PDF или картинку на доску портала, а аудио или видео — прямо встроенным плеером. У PDF впишите страницы, например «12-14» (не больше 30 за раз), или нажмите **«Выбрать визуально»**, чтобы отметить нужные страницы по миниатюрам (диапазон удобно выделять с удерживанием Shift); картинка переносится целиком. Выберите доску: из вкладки «Учебники» доступна любая, из задания — доски его учеников. Если выбранная доска портала уже открыта в другой вкладке, страницы или плеер появятся на ней сразу; иначе доска откроется в новой вкладке. Страницы можно перемещать вместе и рисовать поверх них. Для внешней доски аудио или видео копирует ссылку в буфер обмена — вставьте её на доске через Ctrl+V (на Mac — Cmd+V). Файл Word на доску не переносится;`,
    ],
    [
      'textbooks',
      'Ученик видит открытые ему учебники в своём разделе «Материалы» и может их скачать.',
      `Ученик видит открытые ему материалы в своём разделе «Материалы», может проигрывать аудио и видео прямо в портале или скачивать файлы.

## Встроенный плеер аудио и видео

Загруженные аудио- и видеофайлы воспроизводятся прямо в портале — из списка в «Материалах», из плана урока и из задания (у учителя и ученика):

- для видео открывается встроенный видеоплеер, для аудио — плеер с перемоткой по дорожке;
- скорость воспроизведения переключается от 0.75× до 2×, файл можно скачать кнопкой «Скачать»;
- если браузер не поддерживает редкий формат или кодек (например, старый файл AVI или WMA), портал предложит скачать файл и открыть его в плеере на устройстве.`,
    ],
    [
      'textbooks',
      'встроенном просмотрщике в новой вкладке (на первой привязанной странице). Кнопка сетки в строке учебника сразу открывает визуальный выбор страниц,',
      'встроенном просмотрщике в новой вкладке (на первой привязанной странице), а аудио или видео — во встроенном плеере прямо на странице. Кнопка сетки в строке учебника сразу открывает визуальный выбор страниц,',
    ],
    [
      'boards',
      'обведите ею часть доски, чтобы собрать фигуры в группу с названием.',
      'обведите ею часть доски, чтобы собрать фигуры в группу с названием.\n\nЭлементы доски поддерживают кликабельные ссылки http(s) и встроенные плееры — видео с YouTube, Rutube и VK Видео, а также аудио- и видеофайлы, загруженные в «Материалы». Файлы портала играют прямо на доске; ученик слышит и видит только те материалы, которые открыты ему, его группе или курсу (если файл не открыт ученику или был удалён, на доске появится понятная подсказка).',
    ],
    [
      'boards',
      'Страницы учебника и вырезанные прямоугольные фрагменты страниц тоже можно перенести на доску — из вкладки «Учебники», из учебника задания или прямо из встроенного просмотрщика PDF ([Учебники](/teacher/help/textbooks)). Страницы встают в ряд во фрейме (их принимает только доска портала), а вырезанный фрагмент вставляется картинкой — на доску портала сразу, а для внешней доски копируется картинкой в буфер обмена.',
      'Страницы учебника, вырезанные прямоугольные фрагменты страниц, а также аудио и видео из «Материалов» тоже можно перенести на доску — из вкладки «Учебники», из учебника задания или прямо из встроенного просмотрщика PDF ([Учебники](/teacher/help/textbooks)). Страницы встают в ряд во фрейме (их принимает только доска портала), вырезанный фрагмент вставляется картинкой (на доску портала сразу, а для внешней доски копируется в буфер обмена), а аудио и видео вставляются встроенным плеером на доску портала (или копируются ссылкой для внешней доски).',
    ],
    [
      'homework',
      'нажмите на название, чтобы открыть файл или учебник (PDF-учебник откроется во встроенном просмотрщике в новой вкладке на первой привязанной странице, картинки и прикреплённые файлы PDF — в новой вкладке).',
      'нажмите на название, чтобы открыть файл или учебник (PDF-учебник откроется во встроенном просмотрщике в новой вкладке на первой привязанной странице, аудио и видео — во встроенном плеере, картинки и прикреплённые файлы PDF — в новой вкладке).',
    ],
    [
      'homework',
      'нажатие на название PDF-учебника открывает его во встроенном просмотрщике на первой привязанной странице, картинки и прикреплённые файлы открываются в новой вкладке, а кнопка со стрелкой скачивает файл.',
      'нажатие на название PDF-учебника открывает его во встроенном просмотрщике на первой привязанной странице, аудио и видео играют во встроенном плеере, картинки и прикреплённые файлы открываются в новой вкладке, а кнопка со стрелкой скачивает файл.',
    ],
  ],
  'teacher.en': [
    [
      'textbooks',
      '“Materials” → “Textbooks” stores textbooks, workbooks and other resources, with one file per entry. Supported files are PDF, Word (DOC or DOCX) and images.',
      '“Materials” → “Textbooks” stores textbooks, workbooks, audio, video and other resources, with one file per entry. Supported files are PDF, Word (DOC or DOCX), images, audio (MP3, WAV, OGG, WebM, M4A, AAC, FLAC and others) and video (MP4, WebM, MOV, M4V and others).',
    ],
    [
      'textbooks',
      '3. Choose Textbook, Workbook or Other, and pick a **Course** from the list, or “No course”. Courses are managed in the list of Materials (see below).\n4. PDF pages are counted automatically and an image counts as one page. You can enter a page count for a Word document.',
      '3. Choose Textbook, Workbook, Audio, Video or Other (Audio and Video are selected automatically when you pick an audio or video file), and pick a **Course** from the list, or “No course”. Courses are managed in the list of Materials (see below).\n4. PDF pages are counted automatically and an image counts as one page; audio and video have no page count. You can enter a page count for a Word document.',
    ],
    [
      'textbooks',
      `Search by title or course, pick a type in the Filter menu and select a resource to open it: PDFs open in the portal’s built-in viewer, images open in a new tab, and Word files download. The ⋮ menu provides:

- **Download:** save the original file.
- **Edit:** change its type, title, course, Word page count and sharing, including students of a course.
- **Add to board:** place PDF pages or an image on a portal board. Enter a range such as 12-14 (up to 30 pages at once) or choose **Pick visually** to select pages from thumbnails (hold Shift to select a range). Pages appear in a framed row to the right of existing content — straight away if that portal board is already open in another tab, or in a new tab otherwise; move the frame to move them together. Word documents cannot be added this way. From an assignment, only its students’ boards are offered; from Textbooks, you can choose any board.`,
      `Search by title or course, pick a type in the Filter menu (“All”, “Textbooks”, “Workbooks”, “Audio”, “Video”, “Other”) and select a resource to open it: PDFs open in the portal’s built-in viewer, audio and video play in the built-in player, images open in a new tab, and Word files download. Cards without a cover (Word, audio and video) show a format icon. The ⋮ menu provides:

- **Download:** save the original file.
- **Edit:** change its type, title, course, Word page count and sharing, including students of a course.
- **Add to board:** place PDF pages or an image on a portal board, or embed audio and video as an interactive player. For a PDF, enter a range such as 12-14 (up to 30 pages at once) or choose **Pick visually** to select pages from thumbnails (hold Shift to select a range). Pages or the player appear on the board — straight away if that portal board is already open in another tab, or in a new tab otherwise; move the frame to move pages together. For an external board, audio or video copies its link to the clipboard — paste it with Ctrl+V (Cmd+V on a Mac). Word documents cannot be added this way. From an assignment, only its students’ boards are offered; from Textbooks, you can choose any board.`,
    ],
    [
      'textbooks',
      'Students find shared resources under Materials and can download them. For assignment-specific page access, see [Homework](/teacher/help/homework).',
      `Students find shared resources under Materials and can play audio and video in the portal or download files. For assignment-specific page access, see [Homework](/teacher/help/homework).

## Built-in audio and video player

Uploaded audio and video files play straight inside the portal — from Materials, lesson plans and assignments (for both teacher and student):

- video opens in a native player, and audio opens in a seekable player;
- change playback speed from 0.75× to 2× or choose **Download** to save the original file;
- if a browser cannot decode an older format or codec (such as AVI or WMA), a notice lets you download the file and open it in a player on your device.`,
    ],
    [
      'textbooks',
      'to open it in the built-in viewer in a new tab (at its first attached page). On an attached PDF row, the grid icon opens the visual page picker,',
      'to open it in the built-in viewer in a new tab (at its first attached page), or select an attached audio or video item to play it right away. On an attached PDF row, the grid icon opens the visual page picker,',
    ],
    [
      'boards',
      'draw it around part of the board to gather shapes into a titled group.',
      'draw it around part of the board to gather shapes into a titled group.\n\nElements on a portal board support clickable http(s) links and embedded media players for YouTube, Rutube, VK Video, and audio or video files uploaded to Materials. Portal audio and video play straight on the board; students can only play files shared with them, their group or their course (if a file is not shared or has been deleted, a clear notice appears in place of the player).',
    ],
    [
      'boards',
      'You can also add [textbook pages](/teacher/help/textbooks) from Materials, an attached textbook or the built-in PDF viewer (arranged in a framed row on a portal board), or crop a rectangular area in the PDF viewer and send it as an image — straight onto a portal board, or copied to the clipboard for an external board.',
      'You can also add [textbook pages](/teacher/help/textbooks) from Materials, an attached textbook or the built-in PDF viewer (arranged in a framed row on a portal board), crop a rectangular area in the PDF viewer and send it as an image (straight onto a portal board, or copied to the clipboard for an external board), or send uploaded audio and video from Materials (placed as an interactive player on a portal board, or copied as a link for an external board).',
    ],
    [
      'homework',
      'Select a name to open it (a PDF textbook opens in the built-in viewer in a new tab at its first attached page; images and attached PDF files open in a new tab).',
      'Select a name to open it (a PDF textbook opens in the built-in viewer in a new tab at its first attached page, audio and video play in the built-in player, and images and attached PDF files open in a new tab).',
    ],
    [
      'homework',
      'Selecting a PDF textbook opens it in the built-in viewer at its first attached page; images and attached files open in a new tab, and the arrow button downloads a file.',
      'Selecting a PDF textbook opens it in the built-in viewer at its first attached page, audio and video play in the built-in player, images and attached files open in a new tab, and the arrow button downloads a file.',
    ],
  ],
  'student.ru': [
    [
      'textbooks',
      `Учебники — вкладка раздела «Материалы» (рядом вкладка «Доски»): учебники, рабочие тетради и другие материалы, которые учитель открыл вам или вашей группе. Каждый — карточка с обложкой (первая страница) и названием; фильтры — «Все», «Учебники», «Рабочие тетради», «Другое»; у учебника группы указана её название.

Нажмите на название, чтобы открыть учебник в новой вкладке (файл Word скачается), а кнопка со стрелкой скачивает его. Поле «Поиск по названию» помогает найти нужный учебник. Учебник пропадёт из списка, если учитель закроет к нему доступ или вы выйдете из группы.`,
      `Учебники — вкладка раздела «Материалы» (рядом вкладка «Доски»): учебники, рабочие тетради, аудио, видео и другие материалы, которые учитель открыл вам или вашей группе. У каждого карточка с обложкой (первая страница PDF или картинка; у Word, аудио и видео — значок формата) и названием; фильтры — «Все», «Учебники», «Рабочие тетради», «Аудио», «Видео», «Другое»; у материала группы указано её название.

Нажмите на карточку или название: аудио и видео играют прямо в портале (есть перемотка, скорость от 0.75× до 2× и кнопка «Скачать»; если браузер не воспроизводит редкий формат, файл можно скачать), PDF и картинки открываются в новой вкладке, файл Word скачивается, а кнопка со стрелкой скачивает любой файл. Поле «Поиск по названию» помогает найти нужный материал. Материал пропадёт из списка, если учитель закроет к нему доступ или вы выйдете из группы.`,
    ],
    [
      'lesson',
      'в свою библиотеку: правой кнопкой → «Добавить в библиотеку», открыть — кнопкой «Библиотека» справа вверху.',
      'в свою библиотеку: правой кнопкой → «Добавить в библиотеку», открыть — кнопкой «Библиотека» справа вверху. На доске могут встречаться кликабельные ссылки и встроенные плееры видео и аудио (в том числе файлы из «Материалов»); если файл вам не открыт или удалён, вместо плеера появится подсказка.',
    ],
    [
      'homework',
      'Если к заданию привязан учебник, он есть в задании, в блоке «Учебники», со страницами. Нажмите на название — откроются только нужные страницы; кнопка со стрелкой их скачивает.',
      'Если к заданию привязан учебник, аудио или видео, они есть в задании, в блоке «Учебники» (со страницами для книг). Нажмите на название — аудио и видео откроются во встроенном плеере, а учебник откроется на нужных страницах; кнопка со стрелкой скачивает файл.',
    ],
  ],
  'student.en': [
    [
      'textbooks',
      `Open “Materials” → “Textbooks” to find textbooks, workbooks and other resources shared with you or your group. Each card shows a cover and title. Group resources also show the group’s name.

Search by title or use “All”, “Textbooks”, “Workbooks” and “Other” to filter the list.

Select a title to open the file in a new tab. Word documents download instead. Use the download button to save a copy.

A textbook disappears from this list if your teacher stops sharing it with you or you leave the group it was shared with.`,
      `Open “Materials” → “Textbooks” to find textbooks, workbooks, audio, video and other resources shared with you or your group. Each card shows a cover or format icon and a title. Group resources also show the group’s name.

Search by title or use “All”, “Textbooks”, “Workbooks”, “Audio”, “Video” and “Other” to filter the list.

Select a resource to open it: audio and video play right inside the portal (with 0.75×–2× speed, seeking and “Download”; if your browser cannot play an older format, download the file instead), PDFs and images open in a new tab, and Word documents download. Use the download button on a card to save a copy.

A resource disappears from this list if your teacher stops sharing it with you or you leave the group it was shared with.`,
    ],
    [
      'lesson',
      'To save reusable shapes, select them, right-click and choose “Add to library”. Open your library with the button at the top right.',
      'To save reusable shapes, select them, right-click and choose “Add to library”. Open your library with the button at the top right. Portal boards can also contain clickable links and embedded audio or video players (including files from Materials); if an embedded file is not shared with you or has been removed, a message appears instead of the player.',
    ],
    [
      'homework',
      'Attached textbooks appear under “Textbooks”, with the relevant page numbers. Select a title to open it or use the download button to save the assigned pages.',
      'Attached textbooks, audio and video appear under “Textbooks”, with the relevant page numbers for books. Select a title to play audio or video in the portal or open the textbook, or use the download button to save a copy.',
    ],
  ],
};

/** 501.1: inserted images on a portal board are locked automatically so the eraser leaves them intact. */
const BOARD_LOCK_IMAGES_501: Readonly<
  Record<string, readonly (readonly [string, string, string])[]>
> = {
  'teacher.ru': [
    [
      'boards',
      'встроенным плеером на доску портала (или копируются ссылкой для внешней доски).',
      'встроенным плеером на доску портала (или копируются ссылкой для внешней доски).\n\n' +
        'Перенесённые на доску портала картинки — страницы учебника, изображения из задания, текст картинкой и вырезанные фрагменты — сразу блокируются, ' +
        'чтобы ластик случайно не стирал их при работе, а рамка и текстовые элементы остаются свободными. Чтобы передвинуть или удалить картинку, щёлкните ' +
        'по ней правой кнопкой мыши и выберите «Разблокировать».',
    ],
  ],
  'teacher.en': [
    [
      'boards',
      'a link for an external board).',
      'a link for an external board).\n\n' +
        'Images added to a portal board — textbook pages, attached pictures, image-mode text and cropped snippets — are locked automatically so the eraser ' +
        'does not delete them while you draw over them; the frame and text elements stay unlocked. Right-click an image and choose “Unlock” whenever you ' +
        'want to move or remove it.',
    ],
  ],
  'student.ru': [
    [
      'lesson',
      'Картинки доски появляются по мере загрузки — рисовать можно, не дожидаясь их.',
      'Картинки доски появляются по мере загрузки — рисовать можно, не дожидаясь их. ' +
        'Перенесённые на доску страницы учебника, картинки и фрагменты сразу блокируются, чтобы ластик их не стирал (разблокировать можно правой кнопкой → ' +
        '«Разблокировать»).',
    ],
  ],
  'student.en': [
    [
      'lesson',
      'Images appear as they load, so you can start drawing straight away.',
      'Images appear as they load, so you can start drawing straight away. ' +
        'Pages, pictures and cropped snippets added to the board are locked automatically so the eraser leaves them intact; if you need to move or remove ' +
        'one, right-click it and choose “Unlock”.',
    ],
  ],
};

/** 501.2: configurable pan mouse button in the board menu. */
const BOARD_PAN_BUTTON_501: Readonly<
  Record<string, readonly (readonly [string, string, string])[]>
> = {
  'teacher.ru': [
    [
      'boards',
      '- **Колесо мыши** — «Масштаб» (по умолчанию: колесо приближает и отдаляет) или «Прокрутка (тачпад)» (колесо и два пальца двигают доску, масштаб — щипком или с Ctrl). Запоминается на этом устройстве.',
      '- **Колесо мыши** — «Масштаб» (по умолчанию: колесо приближает и отдаляет) или «Прокрутка (тачпад)» (колесо и два пальца двигают доску, масштаб — щипком или с Ctrl). Запоминается на этом устройстве.\n' +
        '- **Перемещение доски** — «Средняя кнопка» (по умолчанию) или «Правая кнопка» (удерживайте правую кнопку и тяните холст, чтобы двигать доску; короткий щелчок правой кнопкой по-прежнему открывает контекстное меню). Запоминается на этом устройстве.',
    ],
  ],
  'teacher.en': [
    [
      'boards',
      '- **Mouse wheel:** Zoom, or Scroll (touchpad). In scroll mode, pinch or use Ctrl to zoom. This preference is saved on your device.',
      '- **Mouse wheel:** Zoom, or Scroll (touchpad). In scroll mode, pinch or use Ctrl to zoom. This preference is saved on your device.\n' +
        '- **Pan board:** Middle button (default) or Right button (hold the right button and drag to move around the board; a plain right-click still opens the context menu). This preference is saved on your device.',
    ],
  ],
  'student.ru': [
    [
      'lesson',
      'В меню доски (☰) внизу — тема, сетка и что делает колесо мыши: «Масштаб» или «Прокрутка (тачпад)».',
      'В меню доски (☰) внизу — тема, сетка, колесо мыши («Масштаб» или «Прокрутка (тачпад)») и кнопка перемещения доски («Средняя кнопка» или «Правая кнопка»; короткий щелчок правой кнопкой по-прежнему открывает контекстное меню).',
    ],
  ],
  'student.en': [
    [
      'lesson',
      'The board menu (☰) contains the theme, grid and mouse-wheel settings. Choose “Zoom” or “Scroll (touchpad)” to suit your device.',
      'The board menu (☰) contains the theme, grid, mouse-wheel (“Zoom” or “Scroll (touchpad)”) and pan-button (“Middle button” or “Right button”; a plain right-click still opens the context menu) settings, saved on your device.',
    ],
  ],
};

const EDITIONS: readonly (readonly [string, Texts])[] = [
  ['teacher.ru', TEACHER_RU],
  ['teacher.en', TEACHER_EN],
  ['student.ru', STUDENT_RU],
  ['student.en', STUDENT_EN],
  ['admin.ru', ADMIN_RU],
  ['admin.en', ADMIN_EN],
];

describe('help articles after the split into one file per topic', () => {
  it.each(EDITIONS)('%s preserves the baseline with reviewed guidance', (name, texts) => {
    const original = ORIGINAL[name];
    expect(isRecord(original)).toBe(true);
    expect(Object.keys(texts)).toEqual(Object.keys(isRecord(original) ? original : {}));
    if (!isRecord(original)) throw new Error(`Missing edition ${name}`);
    const topic = name.startsWith('admin.') ? 'diagnostics' : 'appearance';
    const article = original[topic];
    if (!isRecord(article) || typeof article['body'] !== 'string') {
      throw new Error(`Missing original article ${name}/${topic}`);
    }
    const ru = name.endsWith('.ru');
    const motion = name.startsWith('admin.')
      ? ''
      : `${ru ? MOTION_RU : MOTION_EN}

`;
    const guidance = (ru ? LOADING_RU : LOADING_EN) + motion;
    let body = article['body'].replace('## ', `${guidance}## `);
    if (name.startsWith('admin.')) {
      const [anchor, disk] = name.endsWith('.ru') ? DISK_USAGE_RU : DISK_USAGE_EN;
      expect(body).toContain(anchor);
      body = body.replace(anchor, anchor + disk);
    }
    const expected: Record<string, unknown> = { ...original, [topic]: { ...article, body } };
    if (name.startsWith('teacher.')) {
      const boards = original['boards'];
      if (!isRecord(boards) || typeof boards['body'] !== 'string') {
        throw new Error(`Missing original article ${name}/boards`);
      }
      const boardGuidance = name.endsWith('.ru') ? BOARD_SIZE_RU : BOARD_SIZE_EN;
      expected['boards'] = {
        ...boards,
        body: boards['body'].replace('## ', `${boardGuidance}## `),
      };
    }
    const backups = original['backups'];
    const backupGuidance = BACKUPS[name];
    if (backupGuidance && (!isRecord(backups) || typeof backups['body'] !== 'string')) {
      throw new Error(`Missing original article ${name}/backups`);
    }
    if (backupGuidance && isRecord(backups) && typeof backups['body'] === 'string')
      expected['backups'] = {
        ...backups,
        body: backupGuidance.reduce(
          (body, [before, after]) => body.replace(before, after),
          backups['body'],
        ),
      };
    const voice = VOICE[name];
    const homework = original['homework'];
    if (voice && isRecord(homework) && typeof homework['body'] === 'string') {
      expect(homework['body']).toContain(voice[0]);
      expected['homework'] = { ...homework, body: homework['body'].replace(...voice) };
    }
    const free = FREE_TIMES[name];
    const schedule = original['schedule'];
    if (free && isRecord(schedule) && typeof schedule['body'] === 'string') {
      expect(schedule['body']).toContain(free[0]);
      expected['schedule'] = { ...schedule, body: schedule['body'].replace(...free) };
    }
    const invite = INVITE[name];
    const login = original['login'];
    if (invite && isRecord(login) && typeof login['body'] === 'string') {
      expect(login['body']).toContain(invite[0]);
      expected['login'] = { ...login, body: login['body'].replace(...invite) };
    }
    const checklist = CHECKLIST[name];
    const first = original['first-steps'];
    if (checklist && isRecord(first) && typeof first['body'] === 'string') {
      expect(first['body']).toContain(checklist[0]);
      expected['first-steps'] = { ...first, body: first['body'].replace(...checklist) };
    }
    for (const [topic, before, after] of [
      ...(WORKING_HOURS[name] ?? []),
      ...(CALL_MODERATION[name] ?? []),
      ...(REVIEW_SHEET[name] ?? []),
      ...(PANE_HANDLE[name] ?? []),
      ...(DATE_TIME[name] ?? []),
      ...(TWO_CARDS[name] ?? []),
      ...(TAP_ROW[name] ?? []),
      ...(ONE_ROW[name] ?? []),
      ...(SUMMON[name] ?? []),
      ...(CALENDAR_SETUP[name] ?? []),
      ...(WRITE_ALL[name] ?? []),
      ...(HERO_ROW[name] ?? []),
      ...(CALL_PRESENCE[name] ?? []),
      ...(PARENTS[name] ?? []),
      ...(PARENT_REQUESTS[name] ?? []),
      ...(PARENT_NOTES[name] ?? []),
      ...(HERO_BAR[name] ?? []),
      ...(AUTO_CAPTIONS[name] ?? []),
      ...(COURSES[name] ?? []),
      ...(PLANS[name] ?? []),
      ...(LESSON_PLAN[name] ?? []),
      ...(PLAN_AI[name] ?? []),
      ...(LESSON_HOMEWORK[name] ?? []),
      ...(PERIOD_SUMMARY[name] ?? []),
      ...(MATERIALS_PANES[name] ?? []),
      ...(LESSON_CARD[name] ?? []),
      ...(BY_PLAN[name] ?? []),
      ...(RELEASE_061[name] ?? []),
      ...(PROFILE_CARDS[name] ?? []),
      ...(ONE_CREATE[name] ?? []),
      ...(CHECK_062[name] ?? []),
      ...(SUMMARY_CARD[name] ?? []),
      ...(SCHEDULE_TABS[name] ?? []),
      ...(OWN_ACCOUNT[name] ?? []),
      ...(NO_IMPORT[name] ?? []),
      ...(ONE_DATE_STYLE[name] ?? []),
      ...(NO_SUMMARY_DRAFT[name] ?? []),
      ...(FRAME_TOOL[name] ?? []),
      ...(MORE_COLOURS[name] ?? []),
      ...(NO_OVERVIEW[name] ?? []),
      ...(ONE_FORM[name] ?? []),
      ...(CALENDAR_CARD[name] ?? []),
      ...(VIDEO_ROW[name] ?? []),
      ...(HIDDEN_CANCELLED[name] ?? []),
      ...(UNLIMITED_TEXTBOOKS[name] ?? []),
      ...(PDF_VIEWER_498[name] ?? []),
      ...(BOARD_MEDIA_500[name] ?? []),
      ...(BOARD_LOCK_IMAGES_501[name] ?? []),
      ...(BOARD_PAN_BUTTON_501[name] ?? []),
    ]) {
      // several reviews of one topic apply in turn
      const reviewed = expected[topic];
      if (isRecord(reviewed) && typeof reviewed['body'] === 'string') {
        expect(reviewed['body']).toContain(before);
        expected[topic] = { ...reviewed, body: reviewed['body'].replace(before, after) };
      }
    }
    const settingsSummary = OWN_ACCOUNT_SUMMARY[name];
    const settings = expected['settings'];
    if (settingsSummary !== undefined && isRecord(settings)) {
      expected['settings'] = { ...settings, summary: settingsSummary };
    }
    // 469.1: «промт» is spelt «промпт» everywhere
    for (const [topic, reviewed] of Object.entries(expected)) {
      if (isRecord(reviewed) && typeof reviewed['body'] === 'string') {
        expected[topic] = { ...reviewed, body: promptSpelling(reviewed['body']) };
      }
    }
    // users see «доска портала» / “portal board”, not «Excalidraw»
    for (const [topic, reviewed] of Object.entries(expected)) {
      if (
        isRecord(reviewed) &&
        typeof reviewed['body'] === 'string' &&
        typeof reviewed['summary'] === 'string'
      ) {
        expected[topic] = {
          ...reviewed,
          summary: portalBoardName(reviewed['summary']),
          body: portalBoardName(reviewed['body']),
        };
      }
    }
    expect(texts).toEqual(expected);
  });

  it('has the parent’s articles in both languages with links to existing articles (455.1)', () => {
    for (const texts of [GUARDIAN_RU, GUARDIAN_EN]) {
      expect(Object.keys(texts).sort()).toEqual([...GUARDIAN_TOPICS].sort());
      for (const text of Object.values(texts)) {
        expect(text.title).not.toBe('');
        for (const [, topic] of text.body.matchAll(/\]\(\/guardian\/help\/([\w-]+)\)/g)) {
          expect(GUARDIAN_TOPICS as readonly string[]).toContain(topic);
        }
      }
    }
  });

  it('has no source line longer than 200 characters', () => {
    const long: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(path);
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
          readFileSync(path, 'utf8')
            .split('\n')
            .forEach((line, index) => {
              if (line.length > 200) {
                long.push(`${path}:${String(index + 1)}`);
              }
            });
        }
      }
    };
    walk(join(process.cwd(), 'src', 'app', 'features', 'help', 'articles'));
    expect(long).toEqual([]);
  });
});
