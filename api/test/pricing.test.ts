import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_RATES, quote } from '../src/pricing.js';

const at = (s: string) => new Date(`2026-12-${s}:00+07:00`);
const total = (a: string, b: string, r = DEFAULT_RATES) => quote(at(a), at(b), r).total;

test('giờ lẻ = gói nhỏ hơn gần nhất + giờ thêm', () => {
  assert.equal(total('28T05:00', '28T09:00'), 230_000); // ví dụ của Quân: 4 tiếng
  assert.equal(total('28T10:00', '28T13:00'), 180_000);
  assert.equal(total('28T10:00', '28T15:00'), 250_000);
  assert.equal(total('28T10:00', '28T17:00'), 350_000);
  assert.equal(total('28T10:00', '28T11:00'), 180_000); // dưới 3 giờ vẫn tính gói 3 giờ
});
test('nửa giờ tính nửa giá, không vượt gói kế tiếp', () => {
  assert.equal(total('28T10:00', '28T13:30'), 205_000);
  assert.equal(total('28T10:00', '28T14:30'), 250_000);
  assert.equal(total('28T10:00', '28T13:05'), 205_000);
});
test('qua đêm và cả ngày theo khung giờ', () => {
  assert.equal(total('28T21:00', '29T09:00'), 350_000);
  assert.equal(total('28T22:00', '29T08:00'), 350_000);
  assert.equal(total('28T20:00', '29T10:00'), 450_000);
  assert.equal(total('28T01:00', '28T08:00'), 350_000);
  assert.equal(total('28T14:00', '29T12:00'), 550_000);
  assert.equal(total('28T14:00', '29T14:00'), 650_000);
  assert.equal(total('28T14:00', '30T12:00'), 1_100_000);
  assert.equal(total('28T13:00', '30T12:00'), 1_150_000);
});
test('gói hiển thị đúng và cộng lại bằng tổng', () => {
  const q = quote(at('28T05:00'), at('28T09:00'), DEFAULT_RATES);
  assert.deepEqual(q.lines, [{ label: 'Combo 3 giờ', amount: 180_000 }, { label: 'Thêm 1 giờ', amount: 50_000 }]);
});
test('giá phòng đã sửa được dùng', () => assert.equal(total('28T05:00', '28T09:00', { ...DEFAULT_RATES, h3: 200_000, extra: 40_000 }), 240_000));
test('ở lâu hơn không bao giờ rẻ hơn', () => {
  for (let h = 0; h < 24; h++) {
    let last = 0;
    for (let m = 60; m <= 60 * 60; m += 30) {
      const s = +at('28T00:00') + h * 3_600_000, t = quote(new Date(s), new Date(s + m * 60_000), DEFAULT_RATES).total;
      assert.ok(t >= last, `vào ${h}h ở ${m / 60}h: ${t} < ${last}`);
      last = t;
    }
  }
});
