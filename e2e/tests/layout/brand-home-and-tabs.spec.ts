import { startSession } from '../support/session';
import { type Page, expect, test } from '@playwright/test';

/**
 * Version 0.24.1, UI fixes after 0.24.0: the rail brand stands in the row of the top strip, the student card
 * has M3 primary tabs (a tab list with the active one selected), and Today shows the queue and the week by the sketches.
 */

const TEACHER_PASSWORD = process.env['E2E_TEACHER_PASSWORD'] ?? 'e2e-teacher-pass';
const RUN = Date.now().toString(36);
const NAME = `Вкладки ${RUN}`;
const WIDE = { width: 1440, height: 900 };

test.describe.configure({ mode: 'serial' });

async function signIn(page: Page): Promise<void> {
  await page.setViewportSize(WIDE);
  await startSession(page, 'teacher', TEACHER_PASSWORD);
}

let studentId = '';

test.beforeAll(async ({ request }) => {
  const login = await request.post('/api/auth/login', {
    data: { login: 'teacher', password: TEACHER_PASSWORD },
  });
  expect(login.ok()).toBe(true);
  const { accessToken } = (await login.json()) as { accessToken: string };
  const created = await request.post('/api/teacher/students', {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { displayName: NAME, email: null, phone: null, note: null },
  });
  expect(created.ok()).toBe(true);
  studentId = ((await created.json()) as { student: { id: string } }).student.id;
});

test('the rail brand stands in the row of the top strip', async ({ page }) => {
  await signIn(page);
  await page.goto('/teacher');
  const brand = page.locator('.tb-side-nav__brand');
  const strip = page.locator('.tb-shell__header');
  await expect(brand).toBeVisible();
  await expect(strip).toBeVisible();
  const brandBox = await brand.boundingBox();
  const stripBox = await strip.boundingBox();
  expect(brandBox).not.toBeNull();
  expect(stripBox).not.toBeNull();
  const brandCentre = (brandBox?.y ?? 0) + (brandBox?.height ?? 0) / 2;
  const stripCentre = (stripBox?.y ?? 0) + (stripBox?.height ?? 0) / 2;
  expect(Math.abs(brandCentre - stripCentre)).toBeLessThanOrEqual(4);
});

test('Today shows the queue and the week', async ({ page }) => {
  await signIn(page);
  await page.goto('/teacher');
  await expect(page.locator('tb-todo-queue')).toBeVisible();
  await expect(page.getByText('Неделя').first()).toBeVisible();
  // 457: M3 has no overline role — no caps labels on Today
  const caps = await page
    .locator('.tb-feed')
    .evaluate(
      (node) =>
        [...node.querySelectorAll('*')].filter(
          (child) => getComputedStyle(child).textTransform === 'uppercase',
        ).length,
    );
  expect(caps).toBe(0);
});

test('the student card has M3 tabs', async ({ page }) => {
  await signIn(page);
  await page.goto(`/teacher/students/${studentId}`);
  const tabs = page.getByRole('tablist');
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole('tab', { name: 'Занятия' })).toHaveAttribute('aria-selected', 'true');
  await tabs.getByRole('tab', { name: 'Профиль' }).click();
  await expect(tabs.getByRole('tab', { name: 'Профиль' })).toHaveAttribute('aria-selected', 'true');
  // M3 primary tabs: a divider under the bar, no filled container
  // 488.11a: the divider runs under the whole row (`.tb-tabs__bar`), the tab list itself has none
  await expect(page.locator('.tb-tabs__bar')).toHaveCSS('border-bottom-width', '1px');
  await expect(page.locator('.p-tablist-tab-list')).toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)',
  );
});
