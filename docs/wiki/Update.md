# Обновление

Если портал поставлен установщиком:

```bash
sudo teacherbox update
```

Команда скачает свежий `compose.yaml` и новые образы и перезапустит портал; данные и `.env` остаются.

При установке вручную — в каталоге с `compose.yaml`:

```bash
curl -fsSLO https://raw.githubusercontent.com/verhoturkin/teacher-box/main/compose.yaml
docker compose pull
docker compose up -d --remove-orphans
```

Первая команда берёт свежий `compose.yaml` (в новых версиях он может измениться), вторая скачивает
новые образы. Если портал собран из исходников — `git pull` и
`docker compose -f compose.yaml -f compose.build.yaml up -d --build --remove-orphans`.

Перед обновлением сделайте резервную копию («Настройки» внизу панели разделов → «Данные» → «Резервные копии» →
«Создать сейчас») и скачайте её. Миграции базы применяются автоматически при старте. Что
изменилось и что проверить после обновления —
[в журнале изменений](https://github.com/verhoturkin/teacher-box/blob/main/CHANGELOG.md).

## Перед обновлением до 0.47.1

В журнале администратора откройте «События». Если есть незавершённые события уведомлений,
повторите их отправку и дождитесь обработки **до обновления**. В 0.47.1 обработчики перенесены
в разделы портала: незавершённые события для прежних обработчиков после обновления не будут
доставлены. Уже созданные уведомления и очередь доставки в мессенджеры сохраняются. Если список
событий пуст, дополнительных действий не нужно.

## Какие переменные читает портал

То, что учитель настраивает под себя, живёт в самом портале ([Настройки](Settings)), а не в `.env`
(префикс `TEACHERBOX_` у переменных ниже опущен).

**Администратор — в портале, сразу.** Эти переменные по-прежнему можно оставить в `.env` — тогда они
действуют, но значение, заданное в портале, важнее:

| Переменные | Раздел «Настроек» администратора |
|---|---|
| `HOMEWORK_MAX_FILE_SIZE`, `HOMEWORK_MAX_FILES_PER_UPLOAD` | «Файлы в заданиях» |
| `*_PROXY`, `NOTIFICATIONS_TELEGRAM_API_URL` | «Сеть и прокси» |
| `IDENTITY_*_TTL`, `IDENTITY_MAX_FAILED_LOGINS`, `IDENTITY_LOCK_DURATION`, `SECURITY_AUTH_RATE_LIMIT_*` | «Вход и сеансы» |
| `BACKUP_CRON`, `BACKUP_KEEP_DAYS`, `BACKUP_GOOGLE_KEEP`, `BOARDS_BACKUP_*` | «Резервные копии» |
| `NOTIFICATIONS_MAX_ATTEMPTS`, `NOTIFICATIONS_LINK_CODE_TTL`, `NOTIFICATIONS_WEBPUSH_SUBJECT` | «Сообщения» |

**Остаются только в `.env`:**

| Переменные | Почему |
|---|---|
| `DOMAIN`, `COMPOSE_PROFILES`, `HTTP_PORT`, `VERSION` | Читает Docker до запуска |
| `MEMORY_LIMIT`, `CPU_LIMIT`, `JAVA_TOOL_OPTIONS` | Лимиты контейнера |
| `LIVEKIT_*`, `MEETINGS_LIVEKIT_*` | Общие с контейнером LiveKit |
| `IDENTITY_TEACHER_LOGIN`, `IDENTITY_TEACHER_PASSWORD`, `IDENTITY_TEACHER_RESET_PASSWORD`, `IDENTITY_ADMIN_*` | Вход, когда в портал не попасть |
| `SECURITY_JWT_SECRET`, `BACKUP_RESTART`, `LOGGING_*` | Нужны до старта |
