import { HelpArticleText } from '@features/help/help.models';

export const calendarsArticle: HelpArticleText = {
  title: 'Calendars',
  summary: 'Subscribe to your schedule or connect Google Calendar',
  body: `
Open “Settings” → “Lessons” → “Lessons in your calendar”. It offers two ways. Google Calendar: lessons appear at once, and moves and \
cancellations follow. Subscription link: works in any calendar — Apple, Outlook, on your phone — but the calendar fetches changes with a delay.

## Subscription link

In the “Lessons in your calendar” card, under “Subscription link”, choose “Get subscription link”. Add the link as a subscription in your phone or computer’s \
calendar app. Lessons update automatically.

Keep this link private: anyone with it can view the schedule. Generate a new link if it has been shared accidentally; the previous one stops working.

Students can create their own subscription links, which include only their lessons.

## Google Calendar

In the “Lessons in your calendar” card, under “Google Calendar”, click “Connect Google”. The first time, a window shows \
the Google Cloud steps: follow them, paste the Client ID and Client secret, and save. Then click “Connect Google” \
again and allow access. Portal lessons appear in a separate calendar in Google Calendar. The portal \
also shows when you are busy with other Google Calendar events so you can avoid scheduling conflicts.
`,
};
