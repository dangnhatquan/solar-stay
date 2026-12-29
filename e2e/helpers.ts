import { expect, Locator, Page } from '@playwright/test';

export async function login(page: Page, user = 'quandn', pass = 'e2e-pass-1') {
  await page.goto('/');
  await page.getByLabel('Tên đăng nhập').fill(user);
  await page.getByLabel('Mật khẩu').fill(pass);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible();
}
/** A day far from today keeps these tests independent of the clock. */
export async function calendar(page: Page, date: string) {
  await page.goto('/schedule');
  await setDate(page.getByLabel('Chọn ngày'), date);
  await expect(page.locator('[data-col="101"]')).toBeVisible();
}
/** Screen position of an hour in a room's column, scrolled into view first. */
export async function spot(page: Page, room: string, hour: number) {
  await page.getByTestId('calendar').evaluate((el, h) => el.scrollTo({ top: h * 48 - 150 }), hour);
  await page.waitForTimeout(150);
  const b = (await page.locator(`[data-col="${room}"]`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + hour * 48 + 3 };
}

/** antd date picker, desktop: type and confirm. */
export async function setDate(input: Locator, iso: string) {
  await input.fill(iso.split('-').reverse().join('/'));
  await input.press('Enter');
}
export const item = (scope: Page | Locator, label: string) => scope.locator('.ant-form-item').filter({ hasText: label }).first();
export async function setTime(page: Page, label: string, time: string) {
  await item(page, label).locator('.ant-select').click();
  const list = page.locator('.ant-select-dropdown:visible');
  const [h, m] = time.split(':').map(Number);
  await list.locator('[class*="list-holder"]').first().evaluate((el, i) => { el.scrollTop = (el.scrollHeight / 48) * i - 60; }, h * 2 + m / 30);
  await list.locator('.ant-select-item-option').filter({ hasText: time }).click();
  await expect(list).toHaveCount(0); // closing animation, or the next call finds two lists
}
