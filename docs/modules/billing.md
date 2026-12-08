# billing

Lessons charged to students, payments, balance, reports, prices. Depends on: `shared`,
`identity::api`, `schedule::api` (events only). Schema `billing`. ADRs:
[0008](../adr/0008-schedule.md) (charging from schedule),
[0011](../adr/0011-groups-and-group-lessons.md) (group prices),
[0014](../adr/0014-portal-settings-reset-and-restore.md) (default price).

## Rules

- Money — `long` minor units + instance currency (`BillingCurrencySetting`, RUB by default); balance
  = payments − charges. `GET/PUT /api/teacher/billing/currency` (`{currency, locked}`): an ISO 4217
  code with minor units (else 422 `billing.currency-invalid`); refused with 409
  `billing.currency-locked` once a charge or a payment exists.
- A lesson recorded by hand without a duration takes the length of the student's last lesson (the
  schedule's lessons bring theirs in `LessonCompleted`), else 60 minutes; billing has no duration
  setting of its own.
- **Charges come from `schedule`:** `LessonCompleted` (conducted / missed-and-paid, per participant
  with its `completionId`) → a charge at the student's price, or the group's price for a group
  lesson; the `completionId` is remembered so redelivery does not double-charge.
  `LessonCompletionRevoked` cancels the charge (the record stays in history as cancelled; the student's and
  guardian's history leaves cancelled charges out, the teacher's shows them behind «Показать
  отменённые», voided payments always stay).
- **Re-marked outcome:** a changed mark comes as `LessonCompletionRevoked` with `replacedBy` and a
  `LessonCompleted` with `replaces` (one schedule transaction; billing gets them in any order).
  The revoke is skipped; the new charge cancels the old one in its own transaction and publishes
  `LessonRecorded` with `previousPrice` (no `LessonCancelled`), so the balance is right either way.
- The teacher can also record a lesson manually and cancel a charge («Снять начисление»).
- Payments — recorded by the teacher, voided if entered by mistake (`PaymentVoided`).
- **Receipts** ([ADR-0038](../adr/0038-files-sent-to-the-bot.md)) — one per payment
  (`payments.receipt_*`): a JPEG, PNG, WebP, HEIC picture or a PDF up to 10 MB, the type recognized
  by the first bytes (`domain/Receipt`), files in the namespace `billing`. The teacher attaches,
  replaces and removes it (a replaced file is deleted after the commit); the teacher and the student
  of the payment download it (another student gets 404). A receipt sent to the bot is kept in
  `pending_receipts` until the payment is recorded with it (`ReceiptService.recordWithPending`, one
  transaction); pending ones older than a day are removed nightly.
- Prices: default lesson price (set in the first-run wizard, stored in DB), per-student price,
  per-group price (created on `GroupCreated` with the default price).
- Monthly report per student in the instance time zone.
- **«Оплаты видит только родитель»** ([ADR-0069](../adr/0069-guardians.md)) — a row of
  `payments_guardians_only` per student, set by the teacher in the student card
  (`PaymentVisibilityService`). Turning it on needs a guardian (`identity::api.Guardians`, else
  422 `billing.no-guardian`); it is effective only while the student has one
  (`hiddenFromStudent` checks both), and `GuardianUnlinked` with no guardian left deletes the row,
  so a guardian linked later does not hide the payments again. While hidden, the student's
  `/api/me/billing/**` answers 404 `billing.hidden` (checked in `MyBillingController` /
  `ReceiptController`, not in the shared services), the bot's «Оплаты» is not offered, and every
  billing notice is marked `guardiansOnly`. The teacher and the guardian see everything.

## Contract (`billing::api`)

Events only: `LessonRecorded`, `LessonCancelled`, `PaymentRecorded`, `PaymentVoided`. Listens
to: `StudentRegistered` (account), `GroupCreated` (group price), `LessonCompleted`,
`LessonCompletionRevoked`, `GuardianUnlinked` (payments shown again without a guardian).

**Notices** (`notices/`, [ADR-0061](../adr/0061-modules-write-their-notifications.md)):
`BillingNotices` listens to these events synchronously (in the publishing transaction) and publishes
`shared.notice.NoticeRequested` for the student with the texts in every language
(`BillingNoticeTexts`), a kind of `BillingNoticeKind` and the link `/cabinet/billing`: a charged or
missed lesson with its price, a removed charge, a payment and a voided payment — each with the new
balance («Баланс» or, when negative, «Задолженность»). A re-marked outcome at the same price sends
nothing; at another price — one «Начисление за занятие … изменено» with the new price and balance.
A plain withdrawn outcome and the teacher's «Снять начисление» keep the «снято» notice. While the payments are hidden from the
student, each of them is `NoticeRequested.guardiansOnly`: `notifications` skips the student and
delivers it to the guardians.

## Data

`student_accounts`, `lessons`, `payments` (+ receipt), `pending_receipts`, `group_prices`,
`payments_guardians_only` (`student_id`, `created_at`), `settings` (default
lesson price; `currency`, kept in
memory by `BillingCurrencySetting` between changes, forgotten by the full reset).

## REST and bot

`/api/teacher/billing/**` (overview, summary (`?month=yyyy-MM`, default the current one; `weeks` —
Monday–Sunday weeks clipped to the month with `income` and `charged`), students/{id}, lessons,
payments, `payments/{id}/receipt` — `PUT` multipart `file`, `DELETE`, `GET`, prices, groups,
reports/monthly, operations; `GET/PUT students/{id}/visibility` — `{studentId, guardiansOnly,
hasGuardians}`, `PUT` body `{guardiansOnly}`), `/api/me/billing` (+ `/summary`,
`/payments/{id}/receipt`; 404 `billing.hidden` while hidden) and `GET /api/me/billing/visible`
(`{visible}`, never hidden); the guardian (`GuardianBillingController`):
`/api/guardian/students/{studentId}/billing` (+ `/summary`, `/payments/{id}/receipt`) — the same
`BillingQueryService` and `ReceiptService.downloadOwn` after `GuardianAccess.require` (not their
child → 404 `student.not-found`, a student or the teacher → 403). Bot actions (`billing/chat`):
record a payment, record a lesson, the student's payments; a guardian's «Баланс» (`billing.family`)
— the same text for each child under their name, hidden payments included.

### Operations journal

`GET /api/teacher/billing/operations?month=yyyy-MM&kind=&studentId=&cancelled=` (teacher only, student 403;
month defaults to the current one) — one flat list of the month, newest first, built from billing's
own `lessons` and `payments` (no cross-module reads). `kind`: `PAYMENT` (amount +), `LESSON`
(conducted, amount −charge), `ABSENCE` (missed — charged; cancelled — amount 0, `voided` — listed only
with `cancelled=true`, default false; the teacher's «Показать отменённые» toggle). A
voided payment stays in the list with `voided: true` and amount 0.

`GET /api/teacher/billing/operations.csv` (same parameters, `cancelled` included, and access) — the same filtered journal
as a download `operations-<yyyy-MM>.csv`: UTF-8 with a BOM, `;` separator, CRLF, columns date
(instance time zone), student, kind, amount in currency units with a decimal comma, comment, voided.
Fields holding `;`, quotes or line breaks are quoted; texts starting with `= + - @` get a leading
`'` against spreadsheet formulas. Student names are included (the teacher's own data); no
income-for-period or year range.

## Frontend

`features/billing/`: `teacher/` (payments page, `student-payments-tab.ts` — the Payments tab of the
student card: four tonal summary tiles for balance, all-time charged, all-time paid and lesson
price, in one row on wide screens and wrapping on compact screens, matching the teacher's payments
overview; price editing lives in `student-price-card.ts` on the Profile tab; monthly report; the
payment dialog takes an optional receipt), `student/` (own payments: a surface pane with balance and
lesson-price figures; history filter chips for all operations, payments and charges), `ledger/` (the
receipt opens from its payment row; the teacher attaches, replaces and removes it from the «📎»
menu), `home/` (finance widgets), `settings/default-price-card.ts` («Время и цена» of the settings
category «Занятия», `/teacher/settings/lessons`, saved on change), `billing-labels.ts`.

On compact screens the teacher's month controls and «Отчёт за месяц» link wrap within the pane.
The report's month picker fits the available width; figure amounts wrap inside their tiles.
