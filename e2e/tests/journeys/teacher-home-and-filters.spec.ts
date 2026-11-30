import { startSession, bearer } from '../support/session';
import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

/**
 * Version 0.15.0 (450.2: the nearest lesson heads the lead pane of Today, figures beside it); the
 * quick actions as a FAB menu on a phone; the help as a modal side sheet where linked articles open with «←»;
 * assignments in «Активные» / «Выполненные» with a search; a search of the boards; one M3 search bar with
 * «Очистить поиск»; «Назад» of a board returns where it was opened from.
 */

const TEACHER_PASSWORD = process.env['E2E_TEACHER_PASSWORD'] ?? 'e2e-teacher-pass';
const RUN = Date.now().toString(36);
const STUDENT = `Ученица выпуска ${RUN}`;
const ASSIGNMENT = `Задание выпуска ${RUN}`;
const BOARD = `Доска выпуска ${RUN}`;
const PHONE = { width: 375, height: 812 };

test.describe.configure({ mode: 'serial' });

let boardId = '';

async function signIn(page: Page, width = 1280): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await startSession(page, 'teacher', TEACHER_PASSWORD);
}

test.beforeAll(async ({ request }) => {
  const headers = await bearer(request);
  const created = await request.post('/api/teacher/students', {
    headers,
    data: { displayName: STUDENT, email: null, phone: null, note: null },
  });
  expect(created.ok()).toBe(true);
  const { student } = (await created.json()) as { student: { id: string } };

  // a lesson in half an hour: the home page has a nearest lesson (maybe another spec's)
  const lesson = await request.post('/api/teacher/schedule/lessons', {
    headers,
    data: {
      studentId: student.id,
      startsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      durationMinutes: 60,
      allowOverlap: true,
    },
  });
  expect(lesson.ok()).toBe(true);

  const assignment = await request.post('/api/teacher/homework/assignments', {
    headers,
    data: { title: ASSIGNMENT, description: 'Упражнения', studentIds: [student.id] },
  });
  expect(assignment.ok()).toBe(true);

  const board = await request.post('/api/teacher/boards', {
    headers,
    data: { kind: 'EXCALIDRAW', title: BOARD, url: null, studentIds: [student.id], groupIds: [] },
  });
  expect(board.ok()).toBe(true);
  ({ id: boardId } = (await board.json()) as { id: string });
});

test('the nearest lesson heads the lead pane of Today, bright, beside a fixed figures pane', async ({
  page,
}) => {
  // 450.2 (board D): from large a flexible lead pane (the hero, then two equal columns) and a
  // fixed 412 dp figures pane
  await signIn(page);
  const hero = page.locator('.tb-feed__main .tb-today-hero');
  await expect(hero).toBeVisible();
  await expect(hero.locator('.tb-time-tile__start')).toHaveText(/\d{2}:\d{2}/);
  // the hero is not repeated in the list beside it
  await expect(page.locator('.tb-today-lesson--next')).toHaveCount(1);
  const look = await hero.evaluate((node) => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--p-md-primary-container)';
    document.body.append(probe);
    const primary = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { background: getComputedStyle(node).backgroundColor, primary };
  });
  expect(look.background).toBe(look.primary);
  // 450.3: the parts of the hero stand side by side in the line, none over another
  const line = await hero.evaluate((node) => {
    const box = (selector: string): [number, number] => {
      const rect = (node.querySelector(selector) as HTMLElement).getBoundingClientRect();
      return [rect.left, rect.right];
    };
    return [box('.tb-today-hero__tile'), box('.tb-today-hero__avatar'), box('.tb-today-hero__who')];
  });
  expect(line[0]?.[1]).toBeLessThanOrEqual(line[1]?.[0] ?? 0);
  expect(line[1]?.[1]).toBeLessThanOrEqual(line[2]?.[0] ?? 0);
  const panes = await page
    .locator('.tb-feed')
    .evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' '));
  expect(panes).toHaveLength(2);
  expect(panes[1]).toBe('412px');
  // 457.1: equal flex columns side by side; a column that shows nothing hides and gives its width
  const columns = await page.locator('.tb-feed__columns').evaluate((node) =>
    [...node.children]
      .filter((child) => getComputedStyle(child).display !== 'none')
      .map((child) => {
        const rect = child.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: Math.round(rect.width) };
      }),
  );
  expect(columns.length).toBeGreaterThan(0);
  expect(new Set(columns.map((column) => column.width)).size).toBe(1);
  for (let i = 1; i < columns.length; i++) {
    expect(columns[i - 1]?.right ?? 0).toBeLessThanOrEqual(columns[i]?.left ?? 0);
  }
});

test('on a phone «Создать» of the home page is a FAB menu', async ({ page }) => {
  await signIn(page, PHONE.width);
  // 232.2: the rail's «Создать» with its six items instead of the four quick actions
  const fab = page.getByRole('button', { name: 'Создать' });
  await fab.click();
  const close = page.getByRole('button', { name: 'Закрыть' });
  await expect(close).toHaveAttribute('aria-expanded', 'true');
  for (const action of ['Занятие', 'Задание', 'Оплата', 'Ученик', 'Доска']) {
    await expect(page.locator('tb-fab-menu').getByRole('link', { name: action })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(fab).toBeFocused();

  // 235.3: «Сообщение» opens the dialog of a new message over the home page
  await fab.click();
  await page.locator('tb-fab-menu').getByRole('button', { name: 'Сообщение' }).click();
  const message = page.getByRole('dialog', { name: 'Сообщение ученикам' });
  await expect(message).toBeVisible();
  await expect(page).toHaveURL(/\/teacher$/);
  // ADR-0050: a full-screen form on a phone closes with «✕» in its header
  await message.getByRole('button', { name: 'Закрыть' }).click();
  await expect(message).toBeHidden();

  await fab.click();
  await page.locator('tb-fab-menu').getByRole('link', { name: 'Оплата' }).click();
  await expect(page).toHaveURL(/\/teacher\/billing/);
});

test('the help is a side sheet: a linked article opens in it and «Назад» returns', async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Справка: Первые шаги' }).click();
  const sheet = page.getByRole('dialog', { name: 'Первые шаги' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Назад' })).toHaveCount(0);

  await sheet.getByRole('link', { name: 'Ученики и приглашения' }).click();
  await expect(page.getByRole('dialog', { name: 'Ученики и приглашения' })).toBeVisible();
  await expect(page).toHaveURL(/\/teacher$/);

  await page.getByRole('dialog').getByRole('button', { name: 'Назад' }).click();
  await expect(page.getByRole('dialog', { name: 'Первые шаги' })).toBeVisible();
});

test('assignments are filtered by a connected group, with a search to clear', async ({ page }) => {
  await signIn(page);
  await page.goto('/teacher/homework');
  const filters = page.getByRole('group', { name: 'Что показать' });
  await expect(filters.getByRole('button', { name: /^Черновики/ })).toBeVisible();
  await expect(filters.getByRole('button', { name: /^Готовые/ })).toBeVisible();
  await filters.getByRole('button', { name: /^Активные/ }).click();

  const search = page.getByRole('searchbox', { name: 'Название или ученик' });
  await search.fill(STUDENT);
  await expect(page.getByRole('link', { name: ASSIGNMENT })).toBeVisible();
  await search.fill(`нет такого ${RUN}`);
  await expect(page.getByText('Ничего не найдено')).toBeVisible();

  await page.getByRole('button', { name: 'Очистить поиск' }).first().click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
});

test('boards are found by a student, and «Назад» of a board returns to the list', async ({
  page,
}) => {
  await signIn(page);
  // 0.26.0: the boards are a tab of «Материалы» with one search
  await page.goto('/teacher/materials?tab=boards');
  const search = page.getByRole('searchbox', { name: 'Название, ученик или группа' });
  await search.fill(STUDENT);
  await expect(page.getByRole('link', { name: BOARD })).toBeVisible();

  await page.getByRole('link', { name: BOARD }).click();
  await expect(page).toHaveURL(new RegExp(`/teacher/boards/${boardId}`));
  await page.getByRole('button', { name: 'Назад', exact: true }).click();
  await expect(page).toHaveURL(/\/teacher\/materials\?tab=boards$/);

  // opened by a link from outside, the board leads to the list of boards
  await page.goto(`/teacher/boards/${boardId}`);
  await expect(page.getByRole('link', { name: 'Доски' })).toBeVisible();
});
