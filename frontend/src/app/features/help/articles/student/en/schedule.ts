import { HelpArticleText } from '@features/help/help.models';

export const scheduleArticle: HelpArticleText = {
  title: 'Schedule and rescheduling',
  summary: 'Find your lessons, request a new time or report an absence',
  body: `
“Schedule” shows your lessons in a week or month view. On a phone it opens in agenda view: choose a day in the week strip to see its lessons. Tap a \
lesson to see its time, topic, boards and meeting link.

On a computer, two tabs sit beside the calendar: “Upcoming” has your next lessons and “My requests”, and “History” has your completed lessons. \
On a phone, the same tabs are below the agenda, and lesson details open in a panel at the bottom of the screen.

## Request a change

Choose “Reschedule” or “Cancel” beside the lesson. To reschedule, suggest a new date and time. You can also include a message for your teacher.

Times when your teacher is unavailable are marked “Busy”. Below the date field the portal offers the free windows of the chosen day such as “9:00–11:30”: tap one to fill in its start, \
or type any time yourself. If the time is taken, a hint says so. \
The portal will tell you if your suggested time is unavailable.

Type the date and time (for example “17.11.2026”, “14:30” or “1430”) or pick them: the calendar icon opens a calendar in a dialog, and the clock icon opens a dial.

Your teacher will receive the request and you will be notified of their response. Check its status in “My requests”. Until your teacher responds, you \
can withdraw it with “Withdraw” or “Withdraw request”.

A late cancellation may be charged as a missed lesson. A request for a recurring lesson applies only to the date you selected.

Your parent may have sent a request too: it is marked “Parent’s request (Name)”. You can withdraw it just like your own, and your teacher’s reply goes to you both.

## Lesson plan

If your teacher has prepared a plan for a lesson, its details have a “Plan: …” line. Select it to expand the plan: the text, the textbook \
pages (open or download them) and the videos with a player. A video transcript appears only when your teacher shows it.

## Group lessons

If you cannot attend a group lesson, choose “I can’t attend”. Let your teacher know in advance so you will not be charged for your absence.

## Lesson summaries

Your teacher writes what you covered in the lesson details (“What we covered”). Completed lessons are also listed on the “History” tab of the \
Schedule page. There is no separate summary notification. If the lesson followed its plan, \
you will see “Covered as planned”, with anything different listed under “Changes to the plan”.

## Add lessons to your own calendar

In “My account”, find “Calendar subscription”, choose “Get subscription link” and add the link to your calendar as a subscription. Lessons will update automatically. \
You can also get the link through a [messaging bot](/cabinet/help/bot).
`,
};
