# ADR-0079. Ссылки и безопасные встраивания на досках Excalidraw

- Статус: принято
- Дата: 2026-12-15
- Пункт плана: 500.1
- Уточняет: [ADR-0028](0028-excalidraw-boards.md) (доски Excalidraw),
  [ADR-0047](0047-video-links-and-transcripts.md) (видео по ссылке)

## Контекст

В [ADR-0028](0028-excalidraw-boards.md) все элементы `embeddable` на досках Excalidraw были
отключены (`validateEmbeddable: () => false`), чтобы не ослаблять Content Security Policy и не
разрешать произвольные внешние `iframe`. При этом на уроке учителю и ученикам нужны три сценария:
кликабельные `http(s)`-ссылки на элементах доски, встроенное видео с уже разрешённых в портале
видеохостингов ([ADR-0047](0047-video-links-and-transcripts.md): YouTube, Rutube, VK Видео) и
воспроизведение загруженных в «Материалы» аудио- и видеофайлов прямо на доске.

## Решение

1. **Кликабельные ссылки — только `http://` и `https://`.** При загрузке сцены с сервера
   (`excalidraw-data.ts`) и при открытии ссылки (`onLinkOpen` в `board-canvas.ts`) проверяется
   схема URL (`isSafeHttpUrl`). Опасные схемы (`javascript:`, `data:`, `vbscript:`, `blob:`) и
   недопустимые адреса сбрасываются или блокируются.
2. **Белый список `embeddable` без расширения CSP.** `validateEmbeddable` принимает только:
   - внешние видеохостинги, уже разрешённые в `frame-src` (`https://www.youtube-nocookie.com`,
     `https://rutube.ru`, `https://vkvideo.ru`); общий разборщик и нормализатор ссылок вынесен в
     `@shared/media/video-embed`, поэтому `boards` и `textbooks` переиспользуют один код без
     нарушения границ фич ([ADR-0058](0058-frontend-feature-directions.md));
   - ссылки на аудио- и видеоматериалы самого портала.
   Новые внешние домены в `docker/nginx/security-headers.conf` и серверную CSP не добавляются.
3. **Канонический формат ссылки для медиа портала.** В `element.link` элемента `embeddable`
   хранится нейтральная к роли и домену относительная ссылка:
   `/media/textbooks/<uuid>?kind=audio` или `/media/textbooks/<uuid>?kind=video` (параметр `kind`
   необязателен: при отсутствии тип определяется по MIME-типу полученного файла). Разборщик также
   принимает такой же путь с текущим `origin` и прямые пути `/api/teacher/textbooks/<uuid>/file` и
   `/api/me/textbooks/<uuid>/file` того же происхождения, нормализуя их к `<uuid>` материала.
4. **Собственный `renderEmbeddable` в React-острове.** `excalidraw-island.ts` всегда возвращает
   собственный элемент (никогда не проваливается в штатный `iframe` Excalidraw):
   - для разрешённых видеохостингов — `<iframe>` с нормализованным адресом (`youtube-nocookie.com`,
     `rutube.ru/play/embed/…`, `vkvideo.ru/video_ext.php?…`) и
     `referrerPolicy="strict-origin-when-cross-origin"`;
   - для медиа портала — компонент `PortalMediaEmbed`, который запрашивает файл через Angular
     `HttpClient` (`BoardsApi.mediaFile` с JWT-авторизацией, обновлением токена и `quietContext`)
     по эндпоинту роли открывшего доску: `/api/teacher/textbooks/{id}/file` для учителя и
     `/api/me/textbooks/{id}/file` для ученика. Полученный `Blob` отдаётся в `<video controls
     playsinline>` или `<audio controls>` через `URL.createObjectURL` и освобождается при
     размонтировании. При `403`, `404` или сетевой ошибке показывается понятная заглушка (для
     временной ошибки — с кнопкой «Повторить»).

### Отклонено

- **Открыть `frame-src` в CSP на произвольные домены** — расширяет поверхность атак и ломает
  строгую модель безопасности портала.
- **Хранить в сцене доски `/api/teacher/textbooks/{id}/file` как канонический адрес или передавать
  JWT в query-параметре `<video src>`** — адрес учителя не работает у ученика, а токен в URL
  попадает в логи и историю.
- **Полагаться на встроенный `iframe` Excalidraw** — для YouTube он использует `youtube.com`
  вместо `youtube-nocookie.com` и не умеет авторизовывать запросы к файлам портала.

## Последствия

- CSP остаётся неизменной (`frame-src 'self' https://www.youtube-nocookie.com https://rutube.ru
  https://vkvideo.ru`, `media-src 'self' blob:`).
- Сцены с встроенными аудио и видео переносимы между доменами (в том числе после восстановления из
  резервной копии) и одинаково открываются у учителя и учеников с проверкой прав доступа.
- Закладывается контракт `portalMediaEmbedUrl` для переноса аудио и видео из «Материалов» на доску
  (пункт 500.2).
