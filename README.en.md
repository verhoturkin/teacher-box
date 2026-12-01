<div align="center">

[Русский](README.md) · **English**

# Teacher Box

#### Your own tutoring portal: students, schedule, homework, payments, calls and whiteboards — on your server, on a computer or a phone.

[Website](https://verhoturkin.github.io/teacher-box/en/)

[Features](#features) •
[Install](#install) •
[Updates](#updates) •
[Backups](#backups) •
[FAQ](#faq) •
[More](#more)

</div>

[![The teacher's home page in Teacher Box](site/screens/en/home.png)](site/screens/en/home.png)

Teacher Box pulls together what a tutor usually keeps in a spreadsheet, a few chats and a
notebook. It belongs to one tutor: strangers can't sign up, and students join from your invite
link and see only their own things. Everything lives on your server
and is backed up every night. The interface is in English and Russian, chosen by each user. All
names, contacts, lessons and payments in the screenshots are made up.

## Features

- **Students, groups and parents.** Send a student an invite link and they choose their own
  username and password. Parents get their own sign-in when you invite them and see their
  children's lessons, homework and payments. Each group can have its own lesson price.
- **Today.** Your home page: open it in the morning and see today's lessons, work to mark and
  who owes you. Ctrl+K searches students, assignments, boards and textbooks.
- **Schedule.** One-off and repeating lessons, drag to reschedule, students' requests to move or
  cancel, reminders, a calendar feed (ICS) and Google Calendar sync.
- **Payments.** Marking a lesson “Completed” or “Missed” charges for it. Every student's balance
  and amount due, a monthly report, receipts.
- **Homework.** Markdown, files and videos; students answer in text, a photo, a file or a voice
  note. A marking queue, grades, “Return for revision”, self-marking quizzes, templates and
  courses, due-date reminders.
- **Calls.** Video calls built in: every student and group has a permanent room, so nobody hunts
  for a link before the lesson. A link to Telemost, Zoom or anything else works too.
- **Whiteboards and textbooks.** Built-in boards you draw on together with the student; one
  button puts an assignment on the board. Textbook pages go into homework and onto boards.
- **Notifications.** Telegram, VK, MAX and browser notifications. From the bot you can mark a
  lesson, answer a request to reschedule or record a payment.
- **AI assistant (optional).** Drafts of assignments, feedback and period summaries with Claude,
  Gemini, DeepSeek, OpenRouter or any OpenAI-compatible service, a local model included. Don't
  need it? Leave it off; the portal loses nothing.
- **Student portal.** The next lesson with a “Join lesson” button, homework with due dates,
  balance, schedule and boards. On a phone it installs like an app.

<table>
<tr>
<td width="50%" align="center">
<a href="site/screens/en/schedule.png"><img src="site/screens/en/schedule.png"
alt="A week's schedule with individual and group lessons" loading="lazy"></a><br>
<sub>Schedule</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/en/homework-review.png"><img src="site/screens/en/homework-review.png"
alt="Marking homework: the student's answer, a grade and a comment" loading="lazy"></a><br>
<sub>Marking homework</sub>
</td>
</tr>
<tr>
<td width="50%" align="center">
<a href="site/screens/en/cabinet-home.png"><img src="site/screens/en/cabinet-home.png"
alt="The student's portal: the next lesson, homework and balance" loading="lazy"></a><br>
<sub>Student portal</sub>
</td>
<td width="50%" align="center">
<a href="site/screens/en/teacher-mobile.png"><img src="site/screens/en/teacher-mobile.png"
alt="The teacher's day on a phone" height="360" loading="lazy"></a><br>
<sub>On a phone</sub>
</td>
</tr>
</table>

## Install

You need a Linux server, computer or NAS with **Docker** and **Docker Compose v2**: at least
2 vCPU and 1.5 GB of memory, 2 vCPU and 2 GB recommended, and at least 60 GB of disk for a large
portal. The portal runs from ready-made `amd64` and `arm64` images, so nothing is built on the
server.

1. Point a domain at the server: calls and students outside your network need HTTPS.
2. Run:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/verhoturkin/teacher-box/main/scripts/install.sh | sudo bash
   ```

   The installer asks for the domain, whether you want calls and a backup key (paste the old one
   when moving servers, otherwise press Enter). It saves the settings to `/opt/teacher-box/.env`
   and starts the portal.
3. At the end it prints the address, the username `teacher`, the password and the **backup key**.
   Put the key in a password manager right away: without it nobody, you included, can open the
   backups in Google Drive.
   `sudo teacherbox backup-key` shows it again later.
4. Open the address, sign in and follow the setup wizard.

After that, look after the portal with `teacherbox`: `status`, `logs`, `update`, `backups`,
`backup-key`, `config`. Installing without the installer, on a NAS or behind your own proxy is
covered on the [Install](https://github.com/verhoturkin/teacher-box/wiki/Install) page of the
wiki — the wiki is in Russian, so a browser translator helps.

To get going: **Create** → **Student** and send the invite link; **Create** → **Lesson**, and
after the lesson mark it “Completed” or “Missed”.

## Updates

```bash
sudo teacherbox update
```

This fetches the latest `compose.yaml` and images and restarts the portal; your data and `.env`
stay. Download a backup first, just in case. What's new is in [CHANGELOG.md](CHANGELOG.md) (in
Russian). Coming from 0.x, 1.0.0 is a fresh install rather than an update.

`sudo teacherbox uninstall` removes the portal from the server entirely: data, images and the
command.

## Backups

- A backup is made every night and whenever you press the button (Settings → Data → Backups).
  You restore from the interface.
- Files (textbooks, attachments, board images) are stored on the server once and shared by all
  backups. Each backup is checked straight away: checksums and a trial restore of the database.
- Backups go to your Google Drive **encrypted** with the key the installer created.
- Backups are kept for 14 days, and the last 3 in Google Drive (you can change both). Payments,
  lessons, attendance and homework are never deleted.

## FAQ

**I forgot the teacher's password.** In `.env` set a new `TEACHERBOX_IDENTITY_TEACHER_PASSWORD`
and `TEACHERBOX_IDENTITY_TEACHER_RESET_PASSWORD=true`, restart the portal, sign in, then set
`..._RESET_PASSWORD` back to `false`.

**A student forgot their password.** Students → the student → Profile → Portal access →
Reset password, and send them the link the portal shows.

**How do I move to another server?** Run the installer on the new server and paste the old backup
key, connect the same Google Drive, copy a backup to the server and restore it.

## Privacy and security

- Students' data stays on your server. Only messages to the messengers you connect and, when you
  ask, texts for the AI assistant leave it.
- Students see only their own things and parents only their children's. The administrator account
  is technical and cannot see students' data.
- From the internet, the portal is reachable over HTTPS only (the installer sets it up for your
  domain).

## More

- [Wiki](https://github.com/verhoturkin/teacher-box/wiki): guides for teachers and administrators.
- Built with Java 25, Spring Boot 4, Spring Modulith and H2; Angular 21, PrimeNG 21 and Material 3
  Expressive; Docker Compose with nginx, LiveKit for calls and Excalidraw for boards.
