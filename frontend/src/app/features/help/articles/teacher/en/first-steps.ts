import { HelpArticleText } from '@features/help/help.models';

export const firstStepsArticle: HelpArticleText = {
  title: 'Getting started',
  summary: 'Set up your teaching space and invite your first students',
  body: `
Teacher Box brings your students, schedule, assignments, payments and notifications together.

The first time you sign in, [initial setup](/teacher/help/setup) takes you through your password, name, portal name and address, time zone, currency, \
lesson price and lesson rules.

## Your first four steps

1. **Add a student.** Choose “Create” → “Student”, or “Students” → “Add student” on a phone. Send the invitation link by email or through a messaging \
app. The student uses it to choose a username and password.
2. **Connect a messaging app.** Open “Settings” → “Notifications and messengers” → “Connect”. The wizard helps you create a bot for Telegram, VK or \
MAX so you can receive reminders and student requests.
3. **Connect the AI assistant** if you want it. It drafts assignments, quizzes and feedback, and you always edit the result. You need a key from an \
AI provider: “Settings” → “AI”.
4. **Schedule a lesson.** Choose “Create” → “Lesson”. Set “Repeat” to once or every one to four weeks.

You already chose the default lesson price during setup. To give one student a different price, open their “Payments” tab.

The “Getting started” checklist under the task cards on your home page tracks these steps and keeps completed ones ticked.

## Your Today page

- **Lessons today** lists the day’s lessons and their status. The current or next lesson is expanded: a countdown or the time remaining, the \
end time, the student or group, the topic and the last board used. If the lesson has a call, “Start lesson” is there too (“Join lesson” while it \
is running). When it ends, the next lesson expands. On a wide screen it sits in its own bright card across the top: during the lesson it shows a bar of the time \
passed, and below are the board, “Call in” and the join button. With no lessons today, the card is called “Next lesson” and shows its day.
- **Mark lessons** lists past lessons awaiting an outcome, with student requests to move or cancel a lesson below them. Choose “Completed” or \
“Missed” in the row to record an outcome; for groups, record attendance.
- **Review submissions** lists work waiting for your review. Choose “Review” to open it.

Each card has its own count and disappears when there is nothing in it; when both are clear, you will see “Nothing urgent”. Long lists show a \
count of additional items.

- **The monthly summary** shows payments received this month, the total outstanding and how many students owe. See “Payments” for who they are.
- **Week** summarises completed lessons, absences, assignments set and work submitted on time, from Monday to Sunday.

Use “Create” in the sidebar for common actions. On a phone, the + button on Today offers the same choices; other sections have their own action \
button.

Next: [Students and invitations](/teacher/help/students), [Schedule and requests](/teacher/help/schedule), [Payments](/teacher/help/billing).
`,
};
