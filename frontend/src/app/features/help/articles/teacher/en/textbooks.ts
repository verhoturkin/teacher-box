import { HelpArticleText } from '@features/help/help.models';

export const textbooksArticle: HelpArticleText = {
  title: 'Textbooks',
  summary: 'Upload resources, share them with students and use selected pages',
  body: `
“Materials” → “Textbooks” stores textbooks, workbooks, audio, video and other resources, with one file per entry. Supported files are PDF, Word (DOC \
or DOCX), images, audio (MP3, WAV, OGG, WebM, M4A, AAC, FLAC and others) and video (MP4, WebM, MOV, M4V and others).

Materials has a list on the left: All materials, your courses, No course and Boards, each with the number of items in it. The right side shows \
the selected item: the tabs “Textbooks · Plans · Assignments” and one row with the search, the Filter menu and the sort. On a phone these are \
two screens: select an item in the list, and the back arrow returns to it.

## Add a textbook

1. Choose “Create” → “Material”, or “Create” → “Material” in Materials: the course selected on the left is filled in.
2. Select a file. The filename provides an initial title; edit it as needed.
3. Choose Textbook, Workbook, Audio, Video or Other (Audio and Video are selected automatically when you pick an audio or video file), and pick a \
**Course** from the list, or “No course”. Courses are managed in the list of Materials (see below).
4. PDF pages are counted automatically and an image counts as one page; audio and video have no page count. You can enter a page count for a Word document.
5. Select students and groups to share it with. Remove a chip to deselect a recipient, or clear the selection. Group sharing includes all current \
members. Choose **Students of a course** to share it with everyone whose current course it is and with the members of groups on that course; a \
student who joins the course sees it straight away. Setting the textbook’s course alone shares it with nobody.

## Courses

A course is a programme such as “English A2” or “GCSE Maths”. Textbooks, plans, assignments, students and groups can be marked with one. \
Courses are listed on the left of Materials: select one to see only its textbooks, plans and assignments; the chosen course stays in the page \
address.

- **+ New course** below the courses: type a name and press Enter; it goes to the end of the list (Esc cancels);
- a course’s “⋮” → **Rename** (Enter saves, Esc cancels);
- drag a course by its handle, or use ↑ and ↓ on the handle, to set the order used everywhere; on a phone, use the course’s “⋮” → Move up or Move down;
- a course’s “⋮” → **Delete…**, after confirming: its textbooks, plans, assignments, students and groups stay without a course, and textbooks \
shared with its students close to them.

Set a student’s or a group’s current course on their Profile tab → “Course” ([Students and invitations](/teacher/help/students)).

## Open and manage resources

Search by title or course, pick a type in the Filter menu (“All”, “Textbooks”, “Workbooks”, “Audio”, “Video”, “Other”) and select a resource to open it: \
PDFs open in the portal’s built-in viewer, audio and video play in the built-in player, images open in a \
new tab, and Word files download. Cards without a cover (Word, audio and video) show a format icon. The ⋮ menu provides:

- **Download:** save the original file.
- **Edit:** change its type, title, course, Word page count and sharing, including students of a course.
- **Add to board:** place PDF pages or an image on a portal board, or embed audio and video as an interactive player. For a PDF, enter a range such as \
12-14 (up to 30 pages at once) or choose **Pick visually** \
to select pages from thumbnails (hold Shift to select a range). Pages or the player appear on the board — straight away if \
that portal board is already open in another tab, or in a new tab otherwise; move the frame to move pages together. For an external board, audio or \
video copies its link to the clipboard — paste it with Ctrl+V (Cmd+V on a Mac). Word documents cannot be added \
this way. From an assignment, only its students’ boards are offered; from Textbooks, you can choose any board.
- **Replace file:** upload a corrected version. PDF pages are counted again.
- **Delete…:** remove the textbook and its file, including its attachments to assignments.

Students find shared resources under Materials and can play audio and video in the portal or download files. For assignment-specific page access, see [Homework](/teacher/help/homework).

## Built-in audio and video player

Uploaded audio and video files play straight inside the portal — from Materials, lesson plans and assignments (for both teacher and student):

- video opens in a native player, and audio opens in a seekable player;
- change playback speed from 0.75× to 2× or choose **Download** to save the original file;
- if a browser cannot decode an older format or codec (such as AVI or WMA), a notice lets you download the file and open it in a player on your device.

## Built-in PDF viewer

Teachers open any PDF textbook inside the portal — from Textbooks, a lesson plan or an assignment (from an assignment or plan, it opens straight at \
the first attached page). The viewer scrolls continuously across pages; jump to a page using the header box or the arrows, and zoom with the toolbar \
buttons, Ctrl + scroll wheel (Cmd on a Mac), Ctrl+Plus/Ctrl+Minus/Ctrl+0 or fit to width.

- **Search inside the PDF:** choose the magnifying glass or press Ctrl+F (Cmd+F on a Mac) to highlight matches across the whole document, then \
press Enter or Shift+Enter to step through them.
- **Text and area tools:** switch between the two modes in the top bar:
  - **Text:** select and copy text straight from the PDF pages;
  - **Area:** drag a rectangle over a page to crop it as an image, then choose **Add to board** (adds the PNG snippet to an open or new portal \
board, or copies it to the clipboard for an external board) or **Copy** to put the image on the clipboard (copying images requires HTTPS).
- **Thumbnails, page grid and page actions:** toggle the thumbnail rail on the left or switch to the full-screen **Page grid**. Tick pages (or hold \
Shift and click to select a range) to open the floating bar at the bottom with **Add to board**, **Create assignment** (opens the new assignment \
editor with this textbook and those pages already filled in) and **Clear**.

The download button in the top-right corner saves the full original PDF.

## Lesson plans

The **Plans** tab of Materials holds lesson plan templates: a lesson takes its own copy of one. Each card shows the title, the course \
and how many times it was used. The course on the left and the search work here too.

1. Choose “Create” → “Lesson plan” to open the plan editor: a title, a **Course** (the course selected on the left is filled in) and the plan \
text (Markdown, with “Text · Preview”).
2. **Textbooks**: choose “Attach a textbook”, then pick the textbook and enter its pages (leave blank for the whole textbook) or choose **Pick \
visually** to select pages from thumbnails. When the plan has a course, only that course’s textbooks are offered. Select an attached PDF’s title \
to open it in the built-in viewer in a new tab (at its first attached page), or select an attached audio or video item to play it right away. On an \
attached PDF row, the grid icon opens the visual page picker, \
✎ changes the pages by typing, and ✕ removes the textbook; up to 20 textbooks.
3. **Videos**: paste a link (up to 5 videos). A YouTube video gets its transcript automatically, in the video’s language; “Change language” picks \
other captions. Students see a transcript only when “Show transcript to students” is on.
4. The plan saves itself a moment after each change (“saved · HH:MM”). **Done** saves the rest and takes you back to Materials.

The card’s “⋮” menu has **Edit**, which opens the editor, and **Delete…**, which deletes the template after you confirm (lesson plans \
made from it stay). Editing a template does not change the copies on lessons.

**With AI** in the editor header (and in the lesson card’s Plan section while it has no plan) opens the assistant: describe the lesson, tick \
what it should draw on — the textbook pages and videos with a transcript in the plan — and a draft comes back. The AI knows the lesson’s topic, \
the summary of the previous lesson and the AI tags of the lesson’s students. “Replace the plan” or “Insert at the end” moves the draft into the plan \
(a replace also narrows the attached textbooks to the pages the AI chose); nothing changes until you press it. The button appears only \
when a model is connected (Settings → AI assistant).

Lesson plans are made from a lesson’s details (+ Plan, then Write or From templates; see Schedule and requests). A plan written for a lesson becomes \
a template automatically the first time you choose Done. Its editor’s “⋮” menu has **Save as template** (no \
template yet) or **Update template** (the template is replaced with this plan after you confirm).
`,
};
