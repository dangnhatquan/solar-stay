import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { calendar, item, login, setDate, setTime, spot } from './helpers.ts';

test('sai mật khẩu báo lỗi, đúng thì vào', async ({ page }) => {
  await page.goto('/bookings');
  await page.getByLabel('Tên đăng nhập').fill('quandn');
  await page.getByLabel('Mật khẩu').fill('sai');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.locator('.ant-message')).toContainText('Sai tên đăng nhập hoặc mật khẩu');
  await login(page);
  await expect(page.getByRole('button', { name: /Glow.*Trống/s })).toBeVisible();
});

test('kéo trên lịch để tạo booking, kéo đuôi để ở thêm', async ({ page }) => {
  await login(page);
  await calendar(page, '2027-05-10');
  const a = await spot(page, '101', 10);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x, a.y + 100, { steps: 4 });
  await page.mouse.move(a.x, a.y + 48 * 2.5, { steps: 4 }); // 10:00 → 13:00
  await page.mouse.up();
  const sheet = page.getByRole('dialog');
  await expect(item(sheet, 'Trả phòng')).toContainText('13:00');
  await expect(sheet.getByText('Thành tiền')).toBeVisible();
  await expect(sheet).toContainText('180.000đ');
  await sheet.getByLabel('Tên khách').fill('Anh Tú');
  await sheet.getByRole('button', { name: 'Tạo booking' }).click();
  await expect(sheet).toContainText('Khách và CCCD');
  await sheet.locator('.ant-drawer-close').click();

  const block = page.locator('[data-col="101"]').getByRole('button', { name: /Anh Tú/ });
  await expect(block).toContainText('10:00–13:00');
  const h = (await page.locator('[data-col="101"] [data-handle="end"]').boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + 6);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2, h.y + 6 + 48, { steps: 6 });
  await page.mouse.up();
  const confirm = page.getByRole('dialog', { name: 'Đổi giờ booking' });
  await expect(confirm).toContainText('10:00–14:00');
  await expect(confirm).toContainText(/Thu thêm\s*50.000đ/);
  await confirm.getByRole('button', { name: 'Lưu giờ mới' }).click();
  await expect(block).toContainText('10:00–14:00');
  await expect(block).toContainText('230k');

  // the next guest cannot start inside the cleaning hour
  const b = await spot(page, '101', 14.5);
  await page.mouse.click(b.x, b.y + 30);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Tạo booking' })).toBeEnabled(); // 15:00 is fine
});

test('cọc, nhận phòng, trả phòng; nhật ký ghi tên', async ({ page }) => {
  await login(page);
  await page.goto('/bookings');
  await page.getByRole('row', { name: /Anh Tú/ }).getByText('Sửa').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Đã nhận cọc' })).toBeDisabled();
  await sheet.getByLabel('Tiền cọc').fill('100000');
  await sheet.getByRole('button', { name: 'Đã nhận cọc' }).click();
  await sheet.getByRole('button', { name: 'Khách nhận phòng' }).click();
  await sheet.getByRole('button', { name: 'Trả phòng, thu 130.000đ' }).click();
  await expect(sheet.locator('.ant-drawer-header')).toContainText('Hoàn thành');
  await sheet.getByText('Lịch sử thay đổi').click();
  await expect(sheet).toContainText('quandn sửa booking');
  await expect(sheet).toContainText('Trạng thái: Đang ở → Hoàn thành');
});

test('bảng booking: xem trang chi tiết, xóa', async ({ page }) => {
  await login(page);
  const made = await page.request.post('/api/bookings', { data: { roomId: 2, start: '2027-05-20T10:00:00+07:00', end: '2027-05-20T14:00:00+07:00', customerName: 'Chú Ba', status: 'deposited', deposit: 30000 } });
  const { id } = await made.json();
  await page.goto('/bookings');
  const row = page.getByRole('row', { name: /Chú Ba/ });
  await row.getByText('Xem').click();
  await expect(page).toHaveURL(new RegExp(`/bookings/${id}$`));
  await expect(page.locator('body')).toContainText('Còn phải thu');
  await expect(page.locator('body')).toContainText('200.000đ');
  await page.getByRole('button', { name: 'Về danh sách booking' }).click();
  await row.getByText('Xóa').click();
  await page.getByRole('button', { name: 'Xóa booking' }).click();
  await expect(row).toHaveCount(0);
  await expect(page).toHaveURL(/\/bookings$/); // confirming must not open the row
  await page.goto(`/bookings/${id}`);
  await expect(page.getByText('Không có booking này')).toBeVisible();
});

test('trả lời câu "mai 5h đến 9h còn phòng không"', async ({ page }) => {
  await login(page);
  expect((await page.request.post('/api/bookings', { data: { roomId: 1, start: '2027-05-11T10:00:00+07:00', end: '2027-05-11T14:00:00+07:00' } })).status()).toBe(201);
  await page.goto('/support');
  await setDate(page.getByLabel('Ngày khách đến'), '2027-05-11');
  await setTime(page, 'Từ giờ', '12:00');
  await setTime(page, 'Đến giờ', '16:00');
  await expect(page.getByRole('heading', { name: 'Còn 3 phòng' })).toBeVisible();
  await expect(page.locator('body')).toContainText('Combo 3 giờ + Thêm 1 giờ');
  await page.getByRole('button', { name: 'Gửi câu trả lời cho khách' }).click();
  await expect(page.locator('.ant-message').getByText('Đã chép')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Phòng Dawn 102: 230.000đ');
  expect(text).not.toContain('Glow');
  await page.getByRole('button', { name: 'Đặt phòng' }).first().click();
  await expect(item(page.getByRole('dialog'), 'Nhận phòng')).toContainText('12:00');
});

test('sửa giá cho mọi phòng, đổi ảnh, tải bảng giá', async ({ page }) => {
  await login(page);
  await page.goto('/rooms');
  await page.getByRole('link', { name: /Dawn/ }).click();
  await page.getByLabel('Combo 3 giờ, đang bán').fill('190000');
  await page.getByRole('textbox', { name: 'Hướng dẫn nhận phòng' }).fill('Lên tầng 1, phòng 102.');
  await page.getByRole('button', { name: 'Lưu, áp dụng giá cho tất cả' }).click();
  await expect(page.locator('.ant-message').getByText('Đã lưu phòng')).toBeVisible();
  await page.locator('input[type=file]').first().setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: readFileSync(new URL('../web/public/icon-512.png', import.meta.url)) });
  await expect(page.getByRole('img', { name: 'Ảnh lớn' })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tải ảnh bảng giá' }).click()]);
  expect(file.suggestedFilename()).toBe('Solar Stay - bang gia Dawn 102.png');
  const png = readFileSync(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/board.png`);
  await page.goto('/rooms');
  await expect(page.getByText('3 giờ 190k')).toHaveCount(4);
});

test('đặt KPI 2 phase, tổng tháng tự cộng', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Doanh thu' }).click();
  await page.getByRole('button', { name: 'Đặt KPI' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Phase 1').fill('15000000');
  await box.getByLabel('Phase 2').fill('18000000');
  await expect(box).toContainText('33.000.000đ');
  await box.getByRole('button', { name: 'Lưu KPI' }).click();
  await expect(box).toHaveCount(0);
  await expect(page.locator('.ant-card', { hasText: 'Cả tháng' }).last()).toContainText('33.000.000đ');
  await page.getByText('30 ngày qua').click();
  await expect(page.locator('body')).toContainText('Trung bình đã có mỗi ngày');
});

test('đổi mật khẩu rồi đăng nhập lại bằng mật khẩu mới', async ({ page }) => {
  await login(page, 'manhpct', 'e2e-pass-2');
  await page.goto('/admins');
  await page.getByLabel('Mật khẩu hiện tại').fill('e2e-pass-2');
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill('e2e-pass-3');
  await page.getByLabel('Nhập lại mật khẩu mới').fill('e2e-pass-3');
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
  await expect(page.locator('.ant-message').getByText('Đã đổi mật khẩu')).toBeVisible();
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await login(page, 'manhpct', 'e2e-pass-3');
});
