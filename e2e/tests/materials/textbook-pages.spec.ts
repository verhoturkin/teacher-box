import { courseId } from '../support/courses';
import { startSession, bearer } from '../support/session';
import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

/**
 * Version 0.10.0: «Учебники» — a textbook with its file shared with a student, the search, a page as a picture
 * for a board; a textbook bound to an assignment by pages, the student gets only those pages; the system bars
 * of a phone in the portal's colours (theme-color and the web app manifest).
 */

const TEACHER_PASSWORD = process.env['E2E_TEACHER_PASSWORD'] ?? 'e2e-teacher-pass';
const RUN = Date.now().toString(36);
const STUDENT = `Ученик с учебником ${RUN}`;
const TEXTBOOK = `Spotlight ${RUN}`;
const AUDIO = `Listening ${RUN}`;
const LOGIN = `book${RUN}`;
const PASSWORD = `pass-${RUN}-book`;

test.describe.configure({ mode: 'serial' });

let studentId = '';
let textbookId = '';
let taskId = '';

/** A minimal valid 8-bit mono 8 kHz WAV file (0.1 s of silence). */
function wav(): Buffer {
  const dataSize = 800;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24);
  buf.writeUInt32LE(8000, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  buf.fill(0x80, 44);
  return buf;
}

/** A small PDF of A4 pages, each with its number. */
function pdf(pages: number): Buffer {
  const objects: string[] = ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const contents: number[] = [];
  for (let page = 1; page <= pages; page++) {
    const stream = `BT /F1 48 Tf 100 700 Td (Page ${String(page)}) Tj ET`;
    objects.push(`<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`);
    contents.push(objects.length);
  }
  const pagesObject = objects.length + pages + 1;
  const kids = contents.map((content) => {
    objects.push(
      `<< /Type /Page /Parent ${String(pagesObject)} 0 R /MediaBox [0 0 595 842] ` +
        `/Contents ${String(content)} 0 R /Resources << /Font << /F1 1 0 R >> >> >>`,
    );
    return `${String(objects.length)} 0 R`;
  });
  objects.push(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${String(pages)} >>`);
  objects.push(`<< /Type /Catalog /Pages ${String(pagesObject)} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = out.length;
    out += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  out += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${String(objects.length + 1)} /Root ${String(objects.length)} 0 R >>\n`;
  out += `startxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function signIn(page: Page, width = 1280, login = 'teacher', password = TEACHER_PASSWORD) {
  await page.setViewportSize({ width, height: 900 });
  await startSession(page, login, password);
}

test.beforeAll(async ({ request }) => {
  const headers = await bearer(request);
  const created = await request.post('/api/teacher/students', {
    headers,
    data: { displayName: STUDENT, email: null, phone: null, note: null },
  });
  expect(created.ok()).toBe(true);
  const { student, invite } = (await created.json()) as {
    student: { id: string };
    invite: { token: string };
  };
  studentId = student.id;
  const accepted = await request.post(`/api/auth/invites/${invite.token}/accept`, {
    data: { login: LOGIN, password: PASSWORD },
  });
  expect(accepted.ok()).toBe(true);

  const textbook = await request.post('/api/teacher/textbooks', {
    headers,
    multipart: {
      file: { name: `${TEXTBOOK}.pdf`, mimeType: 'application/pdf', buffer: pdf(5) },
      kind: 'TEXTBOOK',
      title: TEXTBOOK,
      courseId: await courseId(request, headers, 'Английский'),
      studentIds: student.id,
    },
  });
  expect(textbook.ok()).toBe(true);
  textbookId = ((await textbook.json()) as { id: string }).id;

  const assignment = await request.post('/api/teacher/homework/assignments', {
    headers,
    data: {
      title: `Задание с учебником ${RUN}`,
      description: 'Упражнения',
      studentIds: [student.id],
    },
  });
  expect(assignment.ok()).toBe(true);
  const { id, tasks } = (await assignment.json()) as { id: string; tasks: { taskId: string }[] };
  taskId = tasks[0]?.taskId ?? '';
  const bound = await request.post(`/api/teacher/homework/assignments/${id}/textbooks`, {
    headers,
    data: { textbookId, pages: '2 – 3' },
  });
  expect(bound.ok()).toBe(true);
});

test('the teacher finds the textbook in «Учебники», its PDF pages are counted', async ({
  page,
}) => {
  await signIn(page);
  // 0.26.0: «Учебники» are a tab of «Материалы»
  await page.goto('/teacher/materials?tab=textbooks');
  const feed = page.locator('tb-textbooks-feed');
  const list = feed.getByRole('list', { name: 'Список учебников' });
  await expect(list.getByRole('listitem').filter({ hasText: TEXTBOOK })).toContainText(
    'Учебник · Английский · PDF, 5 с.',
  );
  await expect(list.getByRole('listitem').filter({ hasText: TEXTBOOK })).toContainText(STUDENT);

  const search = page.getByRole('searchbox', { name: 'Название, ученик или группа' });
  await search.fill(`нет такого ${RUN}`);
  await expect(feed.getByText('Ничего не найдено')).toBeVisible();
  await search.fill(RUN);
  await expect(list.getByRole('listitem')).toHaveCount(1);
});

test('a page of a PDF is a picture for a board', async ({ request }) => {
  const headers = await bearer(request);
  const picture = await request.get(`/api/teacher/textbooks/${textbookId}/pages/2`, { headers });
  expect(picture.ok()).toBe(true);
  expect(picture.headers()['content-type']).toBe('image/png');
  expect((await picture.body()).subarray(1, 4).toString('latin1')).toBe('PNG');
  const past = await request.get(`/api/teacher/textbooks/${textbookId}/pages/6`, { headers });
  expect(past.status()).toBe(404);
});

test('the student has the textbook and only the bound pages in the task', async ({
  page,
  request,
}) => {
  await signIn(page, 1280, LOGIN, PASSWORD);
  await page.goto('/cabinet/materials?tab=textbooks');
  await expect(page.getByRole('list', { name: 'Список учебников' })).toContainText(TEXTBOOK);

  await page.goto(`/cabinet/homework/${taskId}`);
  const textbooks = page.getByRole('list', { name: 'Учебники задания' });
  await expect(textbooks).toContainText(TEXTBOOK);
  await expect(textbooks).toContainText('с. 2-3');

  const headers = await bearer(request, LOGIN, PASSWORD);
  const pages = await request.get(`/api/me/homework/tasks/${taskId}/textbooks/${textbookId}`, {
    headers,
  });
  expect(pages.ok()).toBe(true);
  expect(pages.headers()['content-type']).toBe('application/pdf');
  expect(decodeURIComponent(pages.headers()['content-disposition'] ?? '')).toContain(
    '(с. 2-3).pdf',
  );
});

test('the status bar takes the top bar colour, the installed navigation bar the bottom bar one', async ({
  page,
  request,
}) => {
  await signIn(page, 390);
  const header = await page
    .locator('.tb-shell__header')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  const meta = await page.locator('meta[name="theme-color"]').getAttribute('content');
  const rgb = (hex: string): string =>
    `rgb(${[1, 3, 5].map((start) => String(parseInt(hex.slice(start, start + 2), 16))).join(', ')})`;
  expect(rgb(meta ?? '')).toBe(header);

  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await request.get(href ?? '')).json()) as {
    name: string;
    display: string;
    theme_color: string;
    icons: { sizes: string }[];
  };
  expect(manifest.display).toBe('standalone');
  // 0.40.1: the installed app paints its navigation bar with theme_color — the bottom bar's colour
  const bottom = await page
    .locator('.tb-bottom-nav')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(rgb(manifest.theme_color)).toBe(bottom);
  expect(manifest.icons.map((icon) => icon.sizes)).toContain('512x512');
});

test('PDF file endpoint serves HTTP Range requests (206 Partial Content)', async ({ request }) => {
  const headers = await bearer(request);
  const partial = await request.get(`/api/teacher/textbooks/${textbookId}/file`, {
    headers: { ...headers, Range: 'bytes=0-7' },
  });
  expect(partial.status()).toBe(206);
  expect(partial.headers()['accept-ranges']).toBe('bytes');
  expect(partial.headers()['content-range']).toMatch(/^bytes 0-7\/\d+$/);
  expect((await partial.body()).toString('latin1')).toBe('%PDF-1.4');
});

test('the teacher opens a PDF in the in-portal viewer, searches, selects pages and starts homework', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/teacher/materials?tab=textbooks');
  await page.getByRole('button', { name: `Открыть ${TEXTBOOK}` }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/textbooks/${textbookId}$`));
  await expect(page.locator('.tb-pdf-page__canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('из 5')).toBeVisible();

  await page.getByRole('button', { name: 'Поиск по документу (Ctrl+F)' }).click();
  await page.getByRole('searchbox', { name: 'Поиск по тексту учебника' }).fill('Page 3');
  await expect(page.getByText('1 из 1')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Закрыть поиск' }).click();

  await page.getByRole('checkbox', { name: 'Выбрать страницу 2' }).click();
  await page.getByRole('checkbox', { name: 'Выбрать страницу 3' }).click();
  const bar = page.getByRole('toolbar', { name: 'Действия с выбранными страницами' });
  await expect(bar).toContainText('Выбрано: с. 2-3');
  await bar.getByRole('button', { name: 'Создать задание' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/teacher/homework/new\\?textbook=${textbookId}&pages=2-3$`),
  );
});

test('audio uploaded to Materials plays in the in-portal player for teacher and student', async ({
  page,
  request,
}) => {
  const headers = await bearer(request);
  const audio = await request.post('/api/teacher/textbooks', {
    headers,
    multipart: {
      file: { name: `${AUDIO}.wav`, mimeType: 'audio/wav', buffer: wav() },
      kind: 'AUDIO',
      title: AUDIO,
      courseId: await courseId(request, headers, 'Английский'),
      studentIds: studentId,
    },
  });
  expect(audio.ok()).toBe(true);

  await signIn(page);
  await page.goto('/teacher/materials?tab=textbooks');
  const feed = page.locator('tb-textbooks-feed');
  const row = feed.getByRole('list', { name: 'Список учебников' }).getByRole('listitem').filter({
    hasText: AUDIO,
  });
  await expect(row).toContainText('Аудио');
  await row.getByRole('button', { name: `Открыть ${AUDIO}` }).click();
  const dialog = page.getByRole('dialog', { name: AUDIO });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('audio')).toHaveAttribute('src', /^blob:/);
  await dialog.getByRole('button', { name: 'Закрыть' }).click();

  await signIn(page, 1280, LOGIN, PASSWORD);
  await page.goto('/cabinet/materials?tab=textbooks');
  const studentRow = page
    .getByRole('list', { name: 'Список учебников' })
    .getByRole('listitem')
    .filter({ hasText: AUDIO });
  await expect(studentRow).toContainText('Аудио');
  await studentRow.getByRole('button', { name: `Открыть ${AUDIO}` }).click();
  const studentDialog = page.getByRole('dialog', { name: AUDIO });
  await expect(studentDialog).toBeVisible();
  await expect(studentDialog.locator('audio')).toHaveAttribute('src', /^blob:/);
});
