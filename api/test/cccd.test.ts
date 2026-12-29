import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQr, parseText, readIdCard } from '../src/cccd.js';
import { card, noise } from './card.js';

const AN = { idNumber: '079099001234', fullName: 'Trần Thị Bích Ngọc', dateOfBirth: '1999-05-20', gender: 'Nữ', address: '12 Lê Lợi, Bến Nghé, Quận 1, TP. Hồ Chí Minh' };
const QR = '079099001234|024123456|Trần Thị Bích Ngọc|20051999|Nữ|12 Lê Lợi, Bến Nghé, Quận 1, TP. Hồ Chí Minh|10052021';

test('mã QR', () => {
  assert.deepEqual(parseQr(QR), AN);
  assert.equal(parseQr('https://example.com'), null);
  assert.equal(parseQr('999099001234||A|20051999|Nữ|x'), null);
  assert.equal(parseQr(QR.replace('20051999', '31021999'))!.dateOfBirth, null);
});
test('mặt sau (MRZ)', () => {
  const r = parseText('IDVNM0990012345079099001234<<8\n9905203F2405206VNM<<<<<<<<<<<2\nTRAN<<THI<BICH<NGOC<<<<<<<<<<')!;
  assert.deepEqual(r, { idNumber: '079099001234', fullName: 'TRAN THI BICH NGOC', dateOfBirth: '1999-05-20', gender: 'Nữ', address: '' });
});
test('đọc ảnh có QR', async () => {
  const r = await readIdCard(await card(QR));
  assert.equal(r?.source, 'qr');
  assert.deepEqual(r?.card, AN);
});
test('đọc ảnh không có QR bằng OCR', async () => {
  const r = await readIdCard(await card(null));
  assert.equal(r?.source, 'ocr');
  assert.equal(r?.card.idNumber, '079099001234');
  assert.equal(r?.card.fullName, 'TRẦN THỊ BÍCH NGỌC');
  assert.equal(r?.card.dateOfBirth, '1999-05-20');
  assert.equal(r?.card.gender, 'Nữ');
});
test('ảnh không phải thẻ', async () => assert.equal(await readIdCard(await noise()), null));
