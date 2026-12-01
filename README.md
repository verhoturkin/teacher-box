<div align="center">

# Teacher Box

#### Портал репетитора на вашем сервере: ученики, расписание, задания, оплаты, звонки и доски — на компьютере и с телефона.

[Сайт-презентация](https://verhoturkin.github.io/teacher-box/)

[![Версия](https://img.shields.io/github/v/tag/verhoturkin/teacher-box?label=%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%8F&color=4f46e5&style=flat-square)](CHANGELOG.md)
[![CI](https://img.shields.io/github/actions/workflow/status/verhoturkin/teacher-box/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/verhoturkin/teacher-box/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/Docker-amd64%20%C2%B7%20arm64-0db7ed?style=flat-square&logo=docker&logoColor=white)](https://github.com/verhoturkin?tab=packages&repo_name=teacher-box)
[![Java](https://img.shields.io/badge/Java-25-e76f00?style=flat-square&logo=openjdk&logoColor=white)](backend)
[![Angular](https://img.shields.io/badge/Angular-21-dd0031?style=flat-square&logo=angular&logoColor=white)](frontend)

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

- **Ученики и группы.** Приглашение по ссылке: ученик сам задаёт логин и пароль. Родитель видит
  данные своего ребёнка. У групп своя цена занятия.
- **Расписание.** Разовые и регулярные занятия, перенос перетаскиванием, запросы учеников на
  перенос и отмену, напоминания, календарь по ссылке (ICS), синхронизация с Google Календарём.
- **Оплаты.** Занятие списывается отметкой «Проведено» или «Пропуск». Баланс и долги каждого
  ученика, отчёт за месяц, чеки.
- **Домашние задания.** Markdown и файлы, очередь проверки, оценки, возврат на доработку,
  мини-тесты, напоминания о сроке.
- **Звонки.** Встроенные видеозвонки (своя комната у ученика и группы) или внешняя ссылка:
  Телемост, Zoom и другие.
- **Доски и учебники.** Свои Excalidraw-доски: рисуете вместе с учеником, задание кладётся на
  доску одной кнопкой. Учебники с выдачей отдельных страниц в задание и на доску.
- **Уведомления.** Telegram, ВКонтакте, MAX и браузер. Через бота можно отметить занятие,
  ответить на запрос переноса, записать оплату.
- **ИИ-помощник (по желанию).** Черновики заданий и проверок: Claude, Gemini, DeepSeek,
  OpenRouter или локальная модель. Без него портал работает как обычно.
- **Кабинет ученика.** Ближайшее занятие с кнопкой «Войти в урок», задания со сроками, баланс,
  расписание и доски.

Что умеет каждая роль — в вики: [Возможности](https://github.com/verhoturkin/teacher-box/wiki/Features).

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

**Ученик забыл пароль.** «Ученики» → «Ссылка для сброса пароля» в строке ученика.

**Не приходят сообщения в Telegram.** Из России нужен
[прокси](https://github.com/verhoturkin/teacher-box/wiki/Proxy).

**Как перенести портал.** На новом сервере запустите установщик и вставьте прежний ключ копий,
подключите тот же Google Диск, перенесите копию на сервер и восстановите её
([вики](https://github.com/verhoturkin/teacher-box/wiki/Backups)).

Остальное — [вики](https://github.com/verhoturkin/teacher-box/wiki/FAQ).

## Безопасность

- Данные учеников не покидают ваш сервер; наружу уходят только сообщения в подключённые
  мессенджеры и — по нажатию учителя — тексты для ИИ-помощника.
- Ученик видит только своё; администратор технический и данных учеников не видит.
- В интернет — только через HTTPS (его включает установщик с доменом).

## Стек

Java 25, Spring Boot 4, Spring Modulith, файловый H2 · Angular 21, PrimeNG 21, Material 3
Expressive · Docker Compose: nginx и приложение, звонки — LiveKit, доски — Excalidraw.

## Документация

- 📖 [Вики](https://github.com/verhoturkin/teacher-box/wiki) — руководства для учителя и
  администратора.
- 🛠️ [Эксплуатация](docs/operations.md) — команда `teacherbox`, интеграции, диагностика.
- 🧩 [Дизайн-система](docs/design-system.md), [план](docs/PLAN.md) и [правила для агентов](AGENTS.md) —
  для разработчиков.
