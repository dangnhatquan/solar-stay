import { expect, Page, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { item, login, spot } from './helpers.ts';

async function daysAhead(page: Page, n: number) {
  await page.goto('/schedule');
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'Ngày sau' }).tap();
  await expect(page.locator('[data-col="101"]')).toBeVisible();
}

test('nút nổi: tạo nhanh rồi thêm ảnh CCCD', async ({ page }) => {
  await login(page);
  await daysAhead(page, 2);
  await page.getByRole('button', { name: 'Tạo booking' }).last().tap();
  const sheet = page.getByRole('dialog');
  await sheet.locator('.ant-radio-button-wrapper', { hasText: 'Qua đêm' }).tap();
  await expect(sheet).toContainText('350.000đ');
  await sheet.getByRole('button', { name: 'Tạo booking' }).tap(); // room was picked automatically
  await expect(sheet).toContainText('Khách và CCCD');
  const card = process.env.CARD;
  if (card && existsSync(card)) {
    await sheet.locator('input[type=file]').setInputFiles({ name: 'cccd.jpg', mimeType: 'image/jpeg', buffer: readFileSync(card) });
    await expect(sheet.getByLabel('Số CCCD')).toHaveValue('079099001234');
    await expect(sheet.getByLabel('Tên khách')).toHaveValue('Trần Thị Bích Ngọc');
  }
});

test('chạm ô trống để đặt, vuốt đuôi booking để ở thêm', async ({ page }) => {
  await login(page);
  await daysAhead(page, 4);
  const a = await spot(page, '201', 14);
  await page.touchscreen.tap(a.x, a.y);
  const sheet = page.getByRole('dialog');
  await expect(item(sheet, 'Nhận phòng')).toContainText('14:00');
  await sheet.getByRole('button', { name: 'Tạo booking' }).tap();
  await expect(sheet).toContainText('Khách và CCCD');
  await sheet.locator('.ant-drawer-close').tap();
  const h = (await page.locator('[data-col="201"] [data-handle="end"]').boundingBox())!;
  const x = h.x + h.width / 2, y = h.y + 6;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, dy: number) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }] });
  await touch('touchStart', 0);
  for (const d of [15, 40, 70, 96]) await touch('touchMove', d);
  await touch('touchEnd', 0);
  await expect(page.getByRole('dialog', { name: 'Đổi giờ booking' })).toContainText('14:00–19:00');
});

test('không trang nào tràn ngang màn hình iPhone', async ({ page }) => {
  await login(page);
  for (const p of ['/', '/schedule', '/support', '/revenue', '/bookings', '/bookings/1', '/rooms', '/rooms/1', '/admins']) {
    await page.goto(p);
    await expect(page.locator('.ant-spin-spinning')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), p).toBeLessThanOrEqual(0);
  }
});
