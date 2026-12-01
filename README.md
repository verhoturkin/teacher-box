<div align="center">

**Русский** · [English](README.en.md)

# Teacher Box

#### Портал репетитора на вашем сервере: ученики, расписание, задания, оплаты, звонки и доски — на компьютере и с телефона.

[Сайт-презентация](https://verhoturkin.github.io/teacher-box/)

[Возможности](#возможности) •
[Установка](#установка) •
[Обновление](#обновление) •
[Копии и данные](#копии-и-данные) •
[Частые вопросы](#частые-вопросы) •
[Документация](#документация)

</div>

[![Главная страница Teacher Box](site/screens/home.png)](site/screens/home.png)

Один учитель, без регистрации «с улицы»: ученики входят по ссылке-приглашению и видят только своё.
Всё хранится на вашем сервере, копии делаются каждую ночь. Все имена, контакты, занятия и оплаты
на снимках вымышлены.

## Возможности

- **Ученики, группы и родители.** Приглашение по ссылке: ученик сам задаёт логин и пароль. Родитель
  получает свой вход по приглашению учителя и видит занятия, задания и оплаты своих детей. У групп
  своя цена занятия.
- **Сегодня.** Главная страница учителя: ближайшие занятия, работы на проверку, долги; поиск по
  ученикам, заданиям, доскам и учебникам (Ctrl+K).
- **Расписание.** Разовые и регулярные занятия, перенос перетаскиванием, запросы учеников на
  перенос и отмену, напоминания, календарь по ссылке (ICS), синхронизация с Google Календарём.
- **Оплаты.** Занятие списывается отметкой «Проведено» или «Пропуск». Баланс и долги каждого
  ученика, отчёт за месяц, чеки.
- **Домашние задания.** Markdown, файлы и видео, ответ текстом, фото, файлом или голосом; очередь
  проверки, оценки, возврат на доработку, тесты с автопроверкой, шаблоны и курсы, напоминания о
  сроке.
- **Звонки.** Встроенные видеозвонки (своя комната у ученика и группы) или внешняя ссылка:
  Телемост, Zoom и другие.
- **Доски и учебники.** Свои Excalidraw-доски: рисуете вместе с учеником, задание кладётся на
  доску одной кнопкой. Учебники с выдачей отдельных страниц в задание и на доску.
- **Уведомления.** Telegram, ВКонтакте, MAX и браузер. Через бота можно отметить занятие,
  ответить на запрос переноса, записать оплату.
- **ИИ-помощник (по желанию).** Черновики заданий, проверок и итогов за период: Claude, Gemini,
  DeepSeek, OpenRouter или любой OpenAI-совместимый сервис, в том числе локальная модель. Без него
  портал работает как обычно.
- **Кабинет ученика.** Ближайшее занятие с кнопкой «Войти в урок», задания со сроками, баланс,
  расписание и доски. Интерфейс на русском и английском, с телефона ставится как приложение.

Что умеет каждая роль — в вики:
[Возможности](https://github.com/verhoturkin/teacher-box/wiki/Features).

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/schedule.png"><img src="site/screens/schedule.png"
alt="Расписание: индивидуальные и групповые занятия" loading="lazy"></a><br>
<sub>Расписание</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/homework-review.png"><img src="site/screens/homework-review.png"
alt="Проверка домашней работы" loading="lazy"></a><br>
<sub>Проверка работы</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/cabinet-home.png"><img src="site/screens/cabinet-home.png"
alt="Главная страница ученика" loading="lazy"></a><br>
<sub>Кабинет ученика</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/teacher-mobile.png"><img src="site/screens/teacher-mobile.png"
alt="Рабочий день учителя на телефоне" height="360" loading="lazy"></a><br>
<sub>На телефоне</sub>
</td>
</tr>
</table>

## Установка

Нужны сервер, компьютер или NAS с Linux, **Docker** и **Docker Compose v2**. Минимум — 2 vCPU и
1,5 ГБ памяти, рекомендуется 2 vCPU и 2 ГБ, диск — от 60 ГБ для большого портала
([подробнее](https://github.com/verhoturkin/teacher-box/wiki/Install)). Портал ставится из готовых
образов (`amd64` и `arm64`) — сборка на сервере не нужна.

1. Направьте домен на сервер (для звонков и учеников снаружи нужен HTTPS).
2. Выполните одну команду:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/verhoturkin/teacher-box/main/scripts/install.sh | sudo bash
   ```

   Установщик спросит домен, звонки и ключ копий (при переезде — ключ со старого сервера,
   иначе Enter), запишет настройки в `/opt/teacher-box/.env` и запустит портал.
3. В конце он напечатает адрес, логин `teacher`, пароль и **ключ копий**. Сохраните ключ в
   менеджере паролей: без него копии в Google Диске не открыть. Позже его покажет
   `sudo teacherbox backup-key`.
4. Откройте адрес, войдите и пройдите мастер настройки.

Дальше портал обслуживает команда `teacherbox`: `status`, `logs`, `update`, `backups`,
`backup-key`, `config`. Без установщика, на NAS и с собственным прокси —
[вики «Установка»](https://github.com/verhoturkin/teacher-box/wiki/Install).

После установки: **«Создать»** → «Ученик» — отправьте ссылку-приглашение; **«Создать»** →
«Занятие» — после урока отметьте «Проведено» или «Пропуск». Подробнее —
[Первые шаги](https://github.com/verhoturkin/teacher-box/wiki/First-steps).

## Скриншоты

Снимки сделаны на версии 0.62.3. Все имена, контакты, занятия и оплаты на снимках вымышлены.

На демонстрационном портале — двенадцать учеников, четыре группы, курсы, индивидуальные и групповые
занятия, планы уроков, работы на проверке и доработке, мини-тест, оплаты и долги, совместные
доски, учебники, кабинет родителя и страница администратора.

<details>
<summary><b>Кабинет учителя · занятия и ученики</b></summary>

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/home.png">
<img src="site/screens/home.png"
alt="Рабочий день: ближайшее занятие и задачи учителя" loading="lazy">
</a><br><sub>Рабочий день: ближайшее занятие и задачи учителя</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/schedule.png">
<img src="site/screens/schedule.png"
alt="Расписание: индивидуальные и групповые занятия" loading="lazy">
</a><br><sub>Расписание: индивидуальные и групповые занятия</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/students.png">
<img src="site/screens/students.png"
alt="Ученики и группы" loading="lazy">
</a><br><sub>Ученики и группы</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/student-profile.png">
<img src="site/screens/student-profile.png"
alt="Карточка ученика: занятия, задания и баланс" loading="lazy">
</a><br><sub>Карточка ученика: занятия, задания и баланс</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/groups.png">
<img src="site/screens/groups.png"
alt="Группа: состав и общие занятия" loading="lazy">
</a><br><sub>Группа: состав и общие занятия</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/student-summary.png">
<img src="site/screens/student-summary.png"
alt="Итоги за период по ученику: занятия и задания" loading="lazy">
</a><br><sub>Итоги за период по ученику: занятия и задания</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/settings.png">
<img src="site/screens/settings.png"
alt="Настройки занятий, календаря и звонков" loading="lazy">
</a><br><sub>Настройки занятий, календаря и звонков</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/admin-status.png">
<img src="site/screens/admin-status.png"
alt="Кабинет администратора: состояние портала и диагностика" loading="lazy">
</a><br><sub>Кабинет администратора: состояние портала и диагностика</sub>
</td>
</tr>
</table>

</details>

<details>
<summary><b>Задания и оплаты</b></summary>

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/homework.png">
<img src="site/screens/homework.png"
alt="Задания: сроки, статусы и очередь проверки" loading="lazy">
</a><br><sub>Задания: сроки, статусы и очередь проверки</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/assignment.png">
<img src="site/screens/assignment.png"
alt="Задание: условия, учебник и прогресс учеников" loading="lazy">
</a><br><sub>Задание: условия, учебник и прогресс учеников</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/homework-review.png">
<img src="site/screens/homework-review.png"
alt="Проверка ответа: оценка и комментарий" loading="lazy">
</a><br><sub>Проверка ответа: оценка и комментарий</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/billing.png">
<img src="site/screens/billing.png"
alt="Оплаты: начисления, поступления и баланс" loading="lazy">
</a><br><sub>Оплаты: начисления, поступления и баланс</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/billing-report.png">
<img src="site/screens/billing-report.png"
alt="Отчёт по ученикам за месяц" loading="lazy">
</a><br><sub>Отчёт по ученикам за месяц</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/notifications.png">
<img src="site/screens/notifications.png"
alt="Уведомления и сообщения ученикам" loading="lazy">
</a><br><sub>Уведомления и сообщения ученикам</sub>
</td>
</tr>
</table>

</details>

<details>
<summary><b>Видеозвонки</b></summary>

Звонки сняты на работающем LiveKit с отдельными сессиями учителя и учеников.
Вместо личных камер использованы учебные демо-видеопотоки с графиками и решениями задач.

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/call-prejoin.png">
<img src="site/screens/call-prejoin.png"
alt="Перед звонком: проверка камеры и микрофона" loading="lazy">
</a><br><sub>Перед звонком: проверка камеры и микрофона</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/call-individual.png">
<img src="site/screens/call-individual.png"
alt="Индивидуальное занятие: видео ученика и своя камера" loading="lazy">
</a><br><sub>Индивидуальное занятие: видео ученика и своя камера</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/call-group.png">
<img src="site/screens/call-group.png"
alt="Групповое занятие: учитель и два ученика" loading="lazy">
</a><br><sub>Групповое занятие: учитель и два ученика</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/call-mini.png">
<img src="site/screens/call-mini.png"
alt="Свёрнутый звонок во время работы на доске" loading="lazy">
</a><br><sub>Свёрнутый звонок во время работы на доске</sub>
</td>
</tr>
</table>

</details>

<details>
<summary><b>Материалы, мини-тесты и настройки</b></summary>

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/boards.png">
<img src="site/screens/boards.png"
alt="Библиотека совместных и внешних досок" loading="lazy">
</a><br><sub>Библиотека совместных и внешних досок</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/board-editor.png">
<img src="site/screens/board-editor.png"
alt="Совместная доска Excalidraw с разбором задачи" loading="lazy">
</a><br><sub>Совместная доска Excalidraw с разбором задачи</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/textbooks.png">
<img src="site/screens/textbooks.png"
alt="Учебники и рабочие тетради" loading="lazy">
</a><br><sub>Учебники и рабочие тетради</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/lesson-plans.png">
<img src="site/screens/lesson-plans.png"
alt="Курсы и планы уроков" loading="lazy">
</a><br><sub>Курсы и планы уроков</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/lesson-plan-editor.png">
<img src="site/screens/lesson-plan-editor.png"
alt="Редактор плана урока с учебниками" loading="lazy">
</a><br><sub>Редактор плана урока с учебниками</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/ai.png">
<img src="site/screens/ai.png"
alt="Настройки ИИ-помощника" loading="lazy">
</a><br><sub>Настройки ИИ-помощника</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/backups.png">
<img src="site/screens/backups.png"
alt="Резервные копии данных портала" loading="lazy">
</a><br><sub>Резервные копии данных портала</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/cabinet-quiz.png">
<img src="site/screens/cabinet-quiz.png"
alt="Мини-тест с выбором ответа и автоматической проверкой" loading="lazy">
</a><br><sub>Мини-тест с выбором ответа и автоматической проверкой</sub>
</td>
</tr>
</table>

</details>

<details>
<summary><b>Кабинет ученика и родителя</b></summary>

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/cabinet-home.png">
<img src="site/screens/cabinet-home.png"
alt="Главная: ближайшее занятие, задания и баланс" loading="lazy">
</a><br><sub>Главная: ближайшее занятие, задания и баланс</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/family-home.png">
<img src="site/screens/family-home.png"
alt="Кабинет родителя: расписание, задания и оплаты ребёнка" loading="lazy">
</a><br><sub>Кабинет родителя: расписание, задания и оплаты ребёнка</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/cabinet-schedule.png">
<img src="site/screens/cabinet-schedule.png"
alt="Личное расписание ученика" loading="lazy">
</a><br><sub>Личное расписание ученика</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/cabinet-homework.png">
<img src="site/screens/cabinet-homework.png"
alt="Задания ученика и результаты проверки" loading="lazy">
</a><br><sub>Задания ученика и результаты проверки</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/cabinet-billing.png">
<img src="site/screens/cabinet-billing.png"
alt="История занятий и оплат" loading="lazy">
</a><br><sub>История занятий и оплат</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/cabinet-materials.png">
<img src="site/screens/cabinet-materials.png"
alt="Доступные ученику доски и учебники" loading="lazy">
</a><br><sub>Доступные ученику доски и учебники</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/cabinet-notifications.png">
<img src="site/screens/cabinet-notifications.png"
alt="Уведомления о заданиях, оплатах и сообщения учителя" loading="lazy">
</a><br><sub>Уведомления о заданиях, оплатах и сообщения учителя</sub>
</td>
<td></td>
</tr>
</table>

</details>

<details>
<summary><b>На телефоне</b></summary>

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/teacher-mobile.png">
<img src="site/screens/teacher-mobile.png"
alt="Рабочий день учителя на телефоне" loading="lazy">
</a><br><sub>Рабочий день учителя на телефоне</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/cabinet-mobile.png">
<img src="site/screens/cabinet-mobile.png"
alt="Главная ученика на телефоне" loading="lazy">
</a><br><sub>Главная ученика на телефоне</sub>
</td>
</tr>
</table>

</details>

Повторная съёмка галереи — [инструкция](site/README.md).

## Обновление

```bash
sudo teacherbox update
```

Команда скачивает свежий `compose.yaml` и образы и перезапускает портал; данные и `.env`
остаются. Перед обновлением скачайте копию. Что изменилось — [CHANGELOG.md](CHANGELOG.md);
**переход с 0.x на 1.0.0** — новая установка, а не обновление на месте:
[вики «Обновление»](https://github.com/verhoturkin/teacher-box/wiki/Update).

Убрать портал с сервера целиком (данные, образы, команду): `sudo teacherbox uninstall`,
[вики «Удаление»](https://github.com/verhoturkin/teacher-box/wiki/Uninstall).

## Копии и данные

- Копия создаётся каждую ночь и по кнопке («Настройки» → «Данные» → «Резервные копии»);
  восстановление — из интерфейса.
- Файлы (учебники, вложения, картинки досок) лежат на сервере один раз и общие для всех копий.
  Каждая копия проверяется сразу после создания: контрольные суммы и пробное восстановление базы.
- В Google Диск учителя копии уходят **зашифрованными** ключом, который создал установщик.
- Копии любого вида хранятся 14 дней, в Google Диске — последние 3 (меняется в «Настройках»).
  Платежи, занятия, посещаемость и задания не удаляются никогда; что и как долго хранится ещё —
  [эксплуатация](docs/operations.md#обслуживание).

Подробно — [вики «Резервная копия»](https://github.com/verhoturkin/teacher-box/wiki/Backups).

## Частые вопросы

**Учитель забыл пароль.** Задайте в `.env` новый `TEACHERBOX_IDENTITY_TEACHER_PASSWORD` и
`TEACHERBOX_IDENTITY_TEACHER_RESET_PASSWORD=true`, перезапустите портал, войдите и верните
`..._RESET_PASSWORD=false`.

**Ученик забыл пароль.** «Ученики» → ученик → «Профиль» → «Вход в кабинет» → «Сбросить пароль»:
отправьте ученику ссылку, которую покажет портал.

**Не приходят сообщения в Telegram.** Из России нужен
[прокси](https://github.com/verhoturkin/teacher-box/wiki/Proxy).

**Как перенести портал.** На новом сервере запустите установщик и вставьте прежний ключ копий,
подключите тот же Google Диск, перенесите копию на сервер и восстановите её
([вики](https://github.com/verhoturkin/teacher-box/wiki/Backups)).

Остальное — [вики](https://github.com/verhoturkin/teacher-box/wiki/FAQ).

## Безопасность

- Данные учеников не покидают ваш сервер; наружу уходят только сообщения в подключённые
  мессенджеры и — по нажатию учителя — тексты для ИИ-помощника.
- Ученик видит только своё, родитель — только своих детей; администратор технический и данных
  учеников не видит.
- В интернет — только через HTTPS (его включает установщик с доменом).

## Стек

Java 25, Spring Boot 4, Spring Modulith, файловый H2 · Angular 21, PrimeNG 21, Material 3
Expressive · Docker Compose: nginx и приложение, звонки — LiveKit, доски — Excalidraw.

## Документация

- 📖 [Вики](https://github.com/verhoturkin/teacher-box/wiki) — руководства для учителя и
  администратора.
- 🛠️ [Эксплуатация](docs/operations.md) — команда `teacherbox`, интеграции, диагностика.
- 🧩 [Дизайн-система](docs/design-system.md), [план](docs/PLAN.md) и
  [правила для агентов](AGENTS.md) — для разработчиков.
