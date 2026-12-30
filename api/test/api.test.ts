import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { card, noise } from './card.js';

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.endsWith('_test')) throw new Error('Test xóa sạch database: tên database phải kết thúc bằng _test');
process.env.SEED_ADMINS = 'alice:Alice-pass-1,bob:Bob:pass-2';

let base: string, app: any, pool: pg.Pool;
type Res = { status: number; body: any };
const client = () => {
  let cookie = '';
  return async (method: string, path: string, body?: unknown): Promise<Res> => {
    const form = body instanceof FormData;
    const r = await fetch(`${base}/api${path}`, { method, headers: { cookie, ...(body && !form ? { 'content-type': 'application/json' } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await r.text();
    return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  };
};
const at = (s: string) => `2027-03-${s}:00+07:00`;
const files = (field: string, ...images: Buffer[]) => {
  const f = new FormData();
  images.forEach((b, i) => f.append(field, new Blob([new Uint8Array(b)], { type: 'image/jpeg' }), `${i}.jpg`));
  return f;
};

const alice = client(), bob = client();
let rooms: any[];

before(async () => {
  const admin = new pg.Client(url);
  await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await admin.end();
  const { redis } = await import('../src/redis.js');
  await redis.flushdb();
  ({ pool } = await import('../src/db.js'));
  app = await (await import('../src/app.js')).createApp();
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  assert.equal((await alice('POST', '/auth/login', { username: 'alice', password: 'Alice-pass-1' })).status, 200);
  assert.equal((await bob('POST', '/auth/login', { username: 'Bob', password: 'Bob:pass-2' })).status, 200);
  rooms = (await alice('GET', '/rooms')).body;
});
after(async () => {
  await app.close();
  (await import('../src/redis.js')).redis.disconnect();
  await pool.end();
});

test('chưa đăng nhập thì không vào được gì', async () => {
  const anon = client();
  for (const p of ['/rooms', '/bookings', '/dashboard/live', '/admins', '/audit', '/files/id-cards/1/x.jpg'])
    assert.equal((await anon('GET', p)).status, 401, p);
  assert.equal((await anon('POST', '/bookings', {})).status, 401);
  assert.equal((await anon('GET', '/health')).status, 200);
  assert.match((await fetch(`${base}/api/health`)).headers.get('cache-control')!, /no-store/);
});

test('dữ liệu ban đầu: 2 admin, 4 phòng, không lộ mật khẩu', async () => {
  const a = (await alice('GET', '/admins')).body;
  assert.deepEqual(a.map((x: any) => x.username), ['alice', 'bob']);
  assert.deepEqual(rooms.map(r => r.name), ['Glow', 'Dawn', 'Sunset', 'Sunny']);
  assert.ok(!JSON.stringify([a, (await alice('GET', '/audit')).body]).includes('password'));
});

test('tạo nhanh chỉ cần phòng và giờ, tự tính tiền', async () => {
  const r = await alice('POST', '/bookings', { roomId: rooms[0].id, start: at('01T05:00'), end: at('01T09:00') });
  assert.equal(r.status, 201);
  assert.equal(r.body.total, 230_000);
  assert.equal(r.body.status, 'new');
  assert.equal(r.body.createdBy, 'alice');
});

test('chừa 60 phút dọn phòng ở cả hai đầu', async () => {
  const roomId = rooms[0].id;
  assert.equal((await alice('POST', '/bookings', { roomId, start: at('01T09:30'), end: at('01T12:30') })).status, 409);
  assert.equal((await alice('POST', '/bookings', { roomId, start: at('01T01:30'), end: at('01T04:30') })).status, 409);
  assert.equal((await alice('POST', '/bookings', { roomId, start: at('01T10:00'), end: at('01T13:00') })).status, 201);
  const r = await bob('POST', '/bookings', { roomId, start: at('01T06:00'), end: at('01T08:00') });
  assert.match(r.body.message, /Glow 101 đã có booking/);
});

test('20 người giành một phòng: đúng một người được', async () => {
  const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? alice : bob)('POST', '/bookings', { roomId: rooms[1].id, start: at('02T14:00'), end: at('02T17:00') })));
  assert.equal(rs.filter(r => r.status === 201).length, 1);
  assert.equal(rs.filter(r => r.status === 409).length, 19);
});

test('database tự chặn trùng dù bỏ qua queue', async () => {
  const { write } = await import('../src/db.js');
  await assert.rejects(write('x', db => db.query(`INSERT INTO bookings (room_id,start_at,end_at,blocked_until,rates,total,created_by) SELECT room_id,start_at,end_at,blocked_until,rates,total,created_by FROM bookings LIMIT 1`)), /bookings_no_overlap/);
});

test('khách ở thêm: tính lại tiền theo giá lúc đặt; đụng khách sau thì chặn', async () => {
  const roomId = rooms[2].id;
  const b = (await alice('POST', '/bookings', { roomId, start: at('03T10:00'), end: at('03T13:00') })).body;
  await alice('PATCH', `/rooms/${roomId}`, { rates: { ...rooms[2].rates, h3: 999_000 } });
  const ext = await bob('PATCH', `/bookings/${b.id}`, { end: at('03T14:00') });
  assert.equal(ext.body.total, 230_000);
  const quote = (await alice('GET', `/availability?start=${encodeURIComponent(at('03T10:00'))}&end=${encodeURIComponent(at('03T13:00'))}&bookingId=${b.id}`)).body.find((x: any) => x.roomId === roomId);
  assert.deepEqual([quote.available, quote.total], [true, 180_000]);
  await alice('POST', '/bookings', { roomId, start: at('03T18:00'), end: at('03T21:00') });
  assert.equal((await bob('PATCH', `/bookings/${b.id}`, { end: at('03T17:30') })).status, 409);
  assert.equal((await alice('GET', `/bookings/${b.id}`)).body.total, 230_000);
  await alice('PATCH', `/rooms/${roomId}`, { rates: rooms[2].rates });
});

test('luồng trạng thái', async () => {
  const b = (await alice('POST', '/bookings', { roomId: rooms[3].id, start: at('04T10:00'), end: at('04T13:00') })).body;
  const set = (x: object) => alice('PATCH', `/bookings/${b.id}`, x);
  assert.equal((await set({ status: 'completed' })).status, 400);
  assert.equal((await set({ status: 'deposited' })).status, 400); // thiếu tiền cọc
  assert.equal((await set({ status: 'deposited', deposit: 90_000 })).body.deposit, 90_000);
  assert.equal((await set({ status: 'checked_in' })).status, 200);
  assert.equal((await set({ status: 'completed' })).status, 200);
  assert.equal((await set({ end: at('04T15:00') })).status, 400);
  assert.equal((await set({ note: 'quên sạc' })).status, 200);
});

test('hủy thì trả phòng, mở lại mà đã có người khác thì chặn', async () => {
  const slot = { roomId: rooms[3].id, start: at('05T10:00'), end: at('05T13:00') };
  const a = (await alice('POST', '/bookings', slot)).body;
  await alice('PATCH', `/bookings/${a.id}`, { status: 'cancelled' });
  const b = await bob('POST', '/bookings', slot);
  assert.equal(b.status, 201);
  assert.equal((await alice('PATCH', `/bookings/${a.id}`, { status: 'new' })).status, 409);
  assert.equal((await bob('DELETE', `/bookings/${b.body.id}`)).status, 204);
  assert.equal((await alice('GET', `/bookings/${b.body.id}`)).status, 404);
  assert.equal((await alice('PATCH', `/bookings/${a.id}`, { status: 'new' })).status, 200);
});

test('khách về sớm: phòng trống lại sau khi dọn, không giữ tới giờ ra cũ', async () => {
  const iso = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const b = (await alice('POST', '/bookings', { roomId: rooms[3].id, start: iso(-1), end: iso(6), status: 'checked_in' })).body;
  const live = async () => (await alice('GET', '/dashboard/live')).body.find((r: any) => r.id === rooms[3].id).state;
  assert.equal(await live(), 'occupied');
  const done = (await alice('PATCH', `/bookings/${b.id}`, { status: 'completed' })).body;
  assert.ok(+new Date(done.blockedUntil) < Date.now() + 61 * 60_000);
  assert.equal(await live(), 'cleaning');
  assert.equal((await alice('POST', '/bookings', { roomId: rooms[3].id, start: iso(2), end: iso(5) })).status, 201);
});

test('tìm phòng trống theo giờ khách hỏi', async () => {
  const get = async (a: string, b: string) => (await alice('GET', `/availability?start=${encodeURIComponent(at(a))}&end=${encodeURIComponent(at(b))}`));
  const r = (await get('01T05:00', '01T09:00')).body;
  assert.deepEqual(r.map((x: any) => [x.name, x.available, x.total]), [['Glow', false, 230_000], ['Dawn', true, 230_000], ['Sunset', true, 230_000], ['Sunny', true, 230_000]]);
  assert.equal((await get('01T09:00', '01T05:00')).status, 400);
});

test('CCCD: tự điền khách, gộp ảnh cùng số thẻ, ảnh không đọc được vẫn lưu', async () => {
  const b = (await alice('POST', '/bookings', { roomId: rooms[0].id, start: at('10T10:00'), end: at('10T13:00') })).body;
  const qr = '079099001234||Trần Thị Bích Ngọc|20051999|Nữ|12 Lê Lợi, Quận 1|10052021';
  const r = await alice('POST', `/bookings/${b.id}/id-photos`, files('files', await card(qr), await card(null), await noise()));
  assert.equal(r.status, 201);
  assert.deepEqual(r.body.results.map((x: any) => x.source), ['qr', 'ocr', null]);
  const [ngoc, unknown] = r.body.booking.guests;
  assert.equal(r.body.booking.guests.length, 2);
  assert.equal(r.body.booking.customerName, 'Trần Thị Bích Ngọc');
  assert.deepEqual([ngoc.fullName, ngoc.idNumber, ngoc.dateOfBirth, ngoc.photos.length], ['Trần Thị Bích Ngọc', '079099001234', '1999-05-20', 2]);
  assert.equal((await alice('GET', `/files/id-cards/${ngoc.photos[0]}`)).status, 200);
  assert.equal((await client()('GET', `/files/id-cards/${ngoc.photos[0]}`)).status, 401);
  assert.equal((await alice('GET', '/files/id-cards/1/khong-co.jpg')).status, 404);
  assert.equal((await bob('PATCH', `/guests/${unknown.id}`, { fullName: 'Lê Văn Tám' })).body.fullName, 'Lê Văn Tám');
  assert.equal((await alice('POST', `/bookings/${b.id}/id-photos`, files('files', Buffer.from('không phải ảnh')))).status, 400);
  assert.equal((await alice('GET', '/bookings?q=079099001234')).body.length, 1);
});

test('phòng: sửa giá cho tất cả, đổi ảnh, chặn trùng số, chặn xóa khi còn booking', async () => {
  const [g] = rooms;
  await alice('PATCH', `/rooms/${g.id}`, { rates: { ...g.rates, h3: 190_000 }, ratesForAll: true });
  assert.ok((await alice('GET', '/rooms')).body.every((r: any) => r.rates.h3 === 190_000));
  await alice('PATCH', `/rooms/${g.id}`, { rates: g.rates, ratesForAll: true });
  assert.equal((await alice('PATCH', `/rooms/${g.id}`, { rates: { ...g.rates, h3: -1 } })).status, 400);
  const p = await alice('POST', `/rooms/${g.id}/photos/2`, files('file', await noise()));
  assert.ok(p.body.photos[2]);
  assert.equal((await alice('DELETE', `/rooms/${g.id}/photos/2`)).body.photos[2], null);
  assert.equal((await alice('POST', '/rooms', { code: '101', name: 'X' })).status, 409);
  assert.equal((await alice('DELETE', `/rooms/${g.id}`)).status, 409);
  const n = (await alice('POST', '/rooms', { code: '301', name: 'Moon' })).body;
  assert.equal(n.rates.h3, 180_000);
  assert.equal((await alice('DELETE', `/rooms/${n.id}`)).status, 204);
});

test('nhật ký ghi đúng người, trước và sau; không sửa xóa được', async () => {
  const b = (await alice('POST', '/bookings', { roomId: rooms[1].id, start: at('12T10:00'), end: at('12T13:00') })).body;
  await bob('PATCH', `/bookings/${b.id}`, { note: 'khách quen' });
  await alice('DELETE', `/bookings/${b.id}`);
  const log = (await alice('GET', `/audit?entity=bookings&entityId=${b.id}`)).body;
  assert.deepEqual(log.map((l: any) => [l.actor, l.action]), [['alice', 'update'], ['bob', 'update'], ['alice', 'insert']]);
  assert.deepEqual([log[1].before.note, log[1].after.note], ['', 'khách quen']);
  await assert.rejects(pool.query('DELETE FROM audit_logs'), /append-only/);
  await assert.rejects(pool.query(`UPDATE rooms SET name='x'`), /without an actor/);
});

test('doanh thu theo khoảng ngày', async () => {
  const r = (await alice('GET', '/dashboard/revenue?from=2027-03-04&to=2027-03-05')).body;
  assert.deepEqual(r.days.map((d: any) => [d.day, d.earned, d.expected]), [['2027-03-04', 180_000, 0], ['2027-03-05', 0, 180_000]]);
  assert.equal(r.bookings, 2);
  assert.ok(Math.abs(r.occupancy - 6 / (4 * 48)) < 1e-9);
  assert.equal((await alice('GET', '/dashboard/revenue?from=2027-03-05&to=2027-03-04')).status, 400);
});

test('KPI: đặt, sửa, ghi nhật ký, chặn dữ liệu sai', async () => {
  const kpi = '/dashboard/kpi/2027-03';
  assert.deepEqual((await alice('GET', kpi)).body, { phase1: 0, phase2: 0 });
  assert.equal((await alice('PUT', kpi, { phase1: 15_000_000, phase2: 18_000_000 })).status, 200);
  await bob('PUT', kpi, { phase1: 15_000_000, phase2: 20_000_000 });
  assert.deepEqual((await alice('GET', kpi)).body, { phase1: 15_000_000, phase2: 20_000_000 });
  assert.deepEqual((await alice('GET', '/dashboard/kpi/2027-04')).body, { phase1: 0, phase2: 0 });
  const log = (await alice('GET', '/audit?entity=revenue_targets')).body;
  assert.deepEqual(log.map((l: any) => [l.actor, l.action]), [['bob', 'update'], ['alice', 'insert']]);
  assert.equal((await alice('PUT', kpi, { phase1: -1, phase2: 0 })).status, 400);
  assert.equal((await alice('PUT', '/dashboard/kpi/2027-13', { phase1: 1, phase2: 1 })).status, 400);
  assert.equal((await client()('PUT', kpi, { phase1: 1, phase2: 1 })).status, 401);
});

test('đổi mật khẩu: phiên cũ ở máy khác bị đăng xuất, phiên hiện tại vẫn dùng', async () => {
  const other = client();
  await other('POST', '/auth/login', { username: 'bob', password: 'Bob:pass-2' });
  assert.equal((await bob('POST', '/auth/password', { current: 'sai', next: 'New-pass-33' })).status, 400);
  assert.equal((await bob('POST', '/auth/password', { current: 'Bob:pass-2', next: 'ngắn' })).status, 400);
  assert.equal((await bob('POST', '/auth/password', { current: 'Bob:pass-2', next: 'New-pass-33' })).status, 204);
  assert.equal((await other('GET', '/auth/me')).status, 401);
  assert.equal((await bob('GET', '/auth/me')).status, 200);
});

test('khóa tài khoản và chặn dò mật khẩu', async () => {
  const [a, b] = (await alice('GET', '/admins')).body;
  assert.equal((await alice('PATCH', `/admins/${a.id}`, { active: false })).status, 400);
  await alice('PATCH', `/admins/${b.id}`, { active: false });
  assert.equal((await bob('GET', '/rooms')).status, 401);
  await alice('PATCH', `/admins/${b.id}`, { active: true });
  const guess = client();
  for (let i = 0; i < 10; i++) assert.equal((await guess('POST', '/auth/login', { username: 'alice', password: 'x' })).status, 401);
  assert.equal((await guess('POST', '/auth/login', { username: 'alice', password: 'Alice-pass-1' })).status, 429);
});
