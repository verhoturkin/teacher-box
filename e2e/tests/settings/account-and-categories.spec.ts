import { startSession, bearer } from '../support/session';
import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

/**
 * Version 0.9.2: students' photos in billing (and other lists), the teacher's photo, «Мой аккаунт» and the
 * teacher's «Настройки» full width (folding sections, no «Интеграции», «Профиль» or address), no section
 * titles on a phone.
 */

const TEACHER_PASSWORD = process.env['E2E_TEACHER_PASSWORD'] ?? 'e2e-teacher-pass';
const RUN = Date.now().toString(36);
const STUDENT = `Фото в оплатах ${RUN}`;
/** A 1×1 PNG: the server checks the type by its first bytes. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, width = 1280): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await startSession(page, 'teacher', TEACHER_PASSWORD);
}

test('portal gallery previews appearance locally and persists named preferences', async ({
  page,
}) => {
  await signIn(page, 1920);
  const headers = await bearer(page.request);
  const previous = (await (await page.request.get('/api/teacher/portal', { headers })).json()) as {
    name: string;
    address: string | null;
    accent: string;
    scheme: string;
    contrast: string;
  };
  try {
    await page.goto('/teacher/settings/portal');
    // 357.6: four outlined cards; «Тонкая настройка» is open, the help sits beside the scheme
    const identity = page.locator('.tb-portal-identity');
    const appearance = page.locator('.tb-portal-appearance');
    const preview = page.locator('.tb-portal-preview');
    await expect(page.locator('.tb-portal-fine')).toBeVisible();
    await page
      .locator('.tb-portal-fine')
      .getByRole('button', { name: /Справка/ })
      .click();
    await expect(
      page.getByRole('dialog').getByText('Оформление и телефон', { exact: true }),
    ).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).click();
    const gallery = page.getByRole('radiogroup', { name: /^Цветовая схема/ });
    await expect(gallery.getByRole('radio')).toHaveCount(9);
    await gallery.getByRole('radio', { name: 'Монохромная', exact: true }).click();
    // 357.4: the contrast is a segmented button
    await page.getByRole('button', { name: /Повышенный/ }).click();
    const unsaved = (await (await page.request.get('/api/teacher/portal', { headers })).json()) as {
      scheme: string;
    };
    expect(unsaved.scheme).toBe(previous.scheme);
    // 361.1: the save row stands under the colour, not in a floating bar
    await expect(page.getByRole('status').filter({ hasText: 'ученики увидят' })).toBeVisible();
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(page.getByText('Настройки портала сохранены')).toBeVisible();
    await page.reload();
    await expect(gallery.getByRole('radio', { name: 'Монохромная', exact: true })).toBeChecked();
    await expect(page.getByRole('button', { name: /Повышенный/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('radio', { name: 'Свой цвет', exact: true }).click();
    await page.locator('#portal-own-color').fill('#0f766e');
    await page.getByRole('button', { name: 'Отменить', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Монохромная', exact: true })).toBeChecked();
    await page.setViewportSize({ width: 390, height: 844 });
    // the layout settles after the resize: poll until every card has a box, then check the stack
    await expect
      .poll(
        async () => {
          const [compactIdentity, compactAppearance, compactPreview] = await Promise.all([
            identity.boundingBox(),
            appearance.boundingBox(),
            preview.boundingBox(),
          ]);
          return !!(
            compactIdentity &&
            compactAppearance &&
            compactPreview &&
            compactAppearance.y > compactIdentity.y &&
            compactPreview.y > compactAppearance.y &&
            compactPreview.x + compactPreview.width <= 390
          );
        },
        { message: 'identity, appearance and preview stack on a 390 px screen' },
      )
      .toBe(true);
  } finally {
    const response = await page.request.put('/api/teacher/portal', { headers, data: previous });
    expect(response.ok()).toBe(true);
  }
});

test.beforeAll(async ({ request }) => {
  const created = await request.post('/api/teacher/students', {
    headers: await bearer(request),
    data: { displayName: STUDENT, email: null, phone: null, note: null },
  });
  expect(created.ok()).toBe(true);
  const { invite } = (await created.json()) as { invite: { token: string } };
  const login = `pay${RUN}`;
  const password = `pass-${RUN}-pay`;
  const accepted = await request.post(`/api/auth/invites/${invite.token}/accept`, {
    data: { login, password },
  });
  expect(accepted.ok()).toBe(true);
  const photo = await request.put('/api/me/avatar', {
    headers: await bearer(request, login, password),
    multipart: { file: { name: 'me.png', mimeType: 'image/png', buffer: PNG } },
  });
  expect(photo.ok()).toBe(true);
});

test('the teacher sees the student photo in the list of students', async ({ page }) => {
  await signIn(page);
  await page.goto('/teacher/students');
  const row = page.locator('.tb-list > li').filter({ hasText: STUDENT });
  await expect(row.locator('tb-avatar img')).toBeVisible();
});

test('the teacher sets a photo in «Мой аккаунт», a page of its own', async ({ page }) => {
  // the old category of the settings leads to the account page
  await signIn(page, 1600);
  await page.goto('/teacher/settings/account');
  await expect(page).toHaveURL(/\/teacher\/account$/);
  await expect(page.locator('#account-name')).toBeVisible();
  await page
    .locator('input[type="file"][aria-label="Файл фото"]')
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('Фото сохранено')).toBeVisible();
  await expect(page.locator('a[aria-label^="Аккаунт"] tb-avatar img')).toBeVisible();

  await page.getByRole('button', { name: 'Убрать фото' }).click();
  await expect(page.locator('a[aria-label^="Аккаунт"] tb-avatar img')).toHaveCount(0);
});

test('the settings list their categories, without integrations, profile or address', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/teacher/settings');
  // 234.1: list-detail of the categories instead of the fold cards
  const list = page.getByRole('navigation', { name: 'Категории настроек' });
  // 357.1: the categories; the account has a page of its own
  await expect(list.getByRole('link', { name: /^Мой аккаунт/ })).toHaveCount(0);
  for (const category of ['Портал', 'Занятия', 'Мессенджеры', 'ИИ-помощник', 'Данные']) {
    await expect(list.getByRole('link', { name: new RegExp(`^${category}`) })).toBeVisible();
  }
  const main = page.locator('main');
  await expect(main).not.toContainText('Интеграции');
  // the bare settings open «Портал», the account is no longer a category
  await expect(page.locator('#portal-name')).toBeVisible();

  await list.getByRole('link', { name: /^Портал/ }).click();
  await expect(page).toHaveURL(/\/teacher\/settings\/portal$/);
  await expect(page.locator('#portal-name')).toBeVisible();
  await expect(page.locator('#portal-address')).toHaveCount(0);
});

test('the lessons category holds time, price, calls, Google Calendar and the subscription', async ({
  page,
}) => {
  await signIn(page);
  // 357.1: the old calendar, calls and payments addresses lead to «Занятия»
  await page.goto('/teacher/settings/calendar');
  await expect(page).toHaveURL(/\/teacher\/settings\/lessons$/);
  await expect(page.locator('#time-zone')).toContainText('Часовой пояс');
  await expect(page.locator('#default-price')).toContainText('Цена занятия');
  await expect(page.locator('#meetings')).toBeVisible();
  await expect(page.locator('#google')).toBeVisible();
  await expect(page.locator('tb-calendar-feed-panel')).toContainText('Подписка на календарь');

  // 234.2: the schedule no longer holds the subscription
  await page.goto('/teacher/schedule');
  await expect(page.locator('tb-schedule-page')).toBeVisible();
  await expect(page.locator('tb-calendar-feed-panel')).toHaveCount(0);
});

test('the price for new students is in «Занятия», the AI page is a category', async ({ page }) => {
  await signIn(page);
  await page.goto('/teacher/settings/payments');
  await expect(page).toHaveURL(/\/teacher\/settings\/lessons$/);
  await expect(page.locator('#default-price')).toContainText('Цена занятия');

  // 234.4: the payments page no longer holds the price
  await page.goto('/teacher/billing');
  await expect(page.locator('tb-billing-overview-page')).toBeVisible();
  await expect(page.locator('#default-price')).toHaveCount(0);

  // the instance has no AI connection: the category offers to add one
  await page.goto('/teacher/ai');
  await expect(page).toHaveURL(/\/teacher\/settings\/ai$/);
  await expect(page.locator('tb-ai-settings-panel')).toContainText('Подключений пока нет');
  await expect(page.getByRole('navigation', { name: 'Разделы' })).not.toContainText('ИИ-помощник');
});

test('a phone shows no section titles; nested pages keep theirs', async ({ page }) => {
  await signIn(page, 375);
  await page.goto('/teacher/students');
  const title = page.locator('h1.tb-page-title');
  await expect(title).toHaveText('Ученики');
  await expect.poll(async () => (await title.boundingBox())?.height ?? 0).toBeLessThanOrEqual(1);

  await page.goto('/teacher/billing/report');
  await expect(page.locator('h1.tb-page-title')).toBeVisible();
  await expect(
    page.locator('main').getByRole('link', { name: 'Оплаты', exact: true }),
  ).toBeVisible();
});

test('every settings section lays its cards in the same two balanced columns', async ({ page }) => {
  // 448.9: CSS columns, at most two of at least 360 dp, whatever the number of cards
  await signIn(page, 1920);
  for (const address of [
    '/teacher/account',
    '/teacher/settings/lessons',
    '/teacher/settings/data',
  ]) {
    await page.goto(address);
    const grid = page.locator('.tb-settings-grid').first();
    await expect(grid).toBeVisible();
    expect(await grid.evaluate((node) => getComputedStyle(node).columnCount)).toBe('2');
  }
  await page.goto('/teacher/students');
  // 448.11: a message to students is «Создать» → «Сообщение», not a button of this page
  await expect(page.getByRole('button', { name: 'Написать всем' })).toHaveCount(0);
});
