import { startSession } from '../support/session';
import { expect, test, type Page } from '@playwright/test';
import { create } from '../support/create';

/**
 * Version 0.20.0: the teacher gives a student and a group a colour from a fixed palette; their rows in the list
 * (0.20.1; the avatar in 0.20.0) and the chips of the group's member picker take it. Since 0.23.0 the colour is
 * set on the Профиль tab of the card, and the group's card lists its members (Участники).
 */

const TEACHER_PASSWORD = process.env['E2E_TEACHER_PASSWORD'] ?? 'e2e-teacher-pass';

async function signIn(page: Page, login: string, password: string): Promise<void> {
  await startSession(page, login, password);
}

async function pickColor(
  page: Page,
  name: string,
  where = page.getByRole('dialog'),
): Promise<void> {
  await where.locator('tb-label-color-field .p-select').click();
  await page.getByRole('option', { name }).click();
  await expect(where.locator('tb-label-color-field .p-select')).toContainText(name);
}

test('the teacher colours a student and a group', async ({ page }) => {
  const student = `Цвет ${Date.now()}`;
  const group = `Группа ${Date.now()}`;
  await signIn(page, 'teacher', TEACHER_PASSWORD);
  await page.goto('/teacher/students');

  await create(page, 'Ученик');
  await page.getByLabel('Имя и фамилия').fill(student);
  await page.getByRole('button', { name: 'Сохранить' }).click();
  // the invitation link opens after saving
  const invite = page.getByRole('alertdialog', { name: `Ссылка для ученика: ${student}` });
  await invite.getByRole('button', { name: 'Закрыть', exact: true }).last().click();
  await expect(invite).toBeHidden();
  // 0.23.0: the colour is on the Профиль tab of the card, which opens after creating
  // 0.62.0: the colour is in the «Занятия» card of Профиль
  const details = page.locator('p-card').filter({ has: page.locator('tb-label-color-field') });
  await pickColor(page, 'Фиолетовый', details);
  // 488.11a: the profile is saved from the card's tab row
  await page.locator('tb-card-save-actions').getByRole('button', { name: 'Сохранить' }).click();

  const row = page.locator('li', { hasText: student });
  await expect(row.locator('tb-avatar')).toHaveAttribute('data-tb-label', 'violet');
  await expect(row).not.toHaveAttribute('data-tb-label');

  await create(page, 'Ученик');
  await page
    .getByRole('dialog', { name: 'Новый ученик' })
    .getByRole('button', { name: 'Группа', exact: true })
    .click();
  await page.getByLabel('Название').fill(group);
  await page.locator('p-multiselect:has(#group-members)').click();
  await page.getByRole('option', { name: student }).click();
  // PrimeNG listens for Escape once the list has opened; the clip (0.53.0) keeps the box still meanwhile
  await expect(page.locator('.p-anchored-overlay-enter-active')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('dialog').locator('.p-multiselect-chip', { hasText: student }),
  ).toHaveAttribute('data-tb-label', 'violet');
  await page.getByRole('dialog').getByRole('button', { name: 'Создать', exact: true }).click();
  // 0.23.0: the group's card opens on Профиль; 488.11a: its colour is in «Занятия», saved from the tab row
  await expect(page).toHaveURL(/\/teacher\/groups\/.+tab=profile/);
  const groupDetails = page.locator('p-card').filter({ has: page.locator('tb-label-color-field') });
  await pickColor(page, 'Салатовый', groupDetails);
  await page.locator('tb-card-save-actions').getByRole('button', { name: 'Сохранить' }).click();

  await expect(page.locator('li', { hasText: group }).locator('.tb-list__lead')).toHaveAttribute(
    'data-tb-label',
    'lime',
  );

  // 0.23.0: Участники lists the members in their colours and takes one off in place
  await page.getByRole('tab', { name: 'Участники' }).click();
  await expect(page).toHaveURL(/tab=members/);
  const member = page
    .locator('ul.tb-list[aria-label="Участники"] > li')
    .filter({ hasText: student });
  await expect(member.locator('tb-avatar')).toHaveAttribute('data-tb-label', 'violet');
  await member.getByRole('button', { name: `Убрать из группы: ${student}` }).click();
  await expect(member).toHaveCount(0);
  await expect(page.getByText('В группе пока никого')).toBeVisible();
});
