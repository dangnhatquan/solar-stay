import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { BOOKING_COLS, BOOKING_FROM, BookingsService, conflicts, CreateBooking, STATUSES, UpdateBooking } from './bookings.service.js';
import { readIdCard } from './cccd.js';
import { pool, write } from './db.js';
import { Day, Id, Instant, Me, upload, User, Zod } from './http.js';
import { quote } from './pricing.js';
import { ROOM_COLS } from './rooms.js';
import { putImage } from './storage.js';

const GUEST_COLS = `id, booking_id AS "bookingId", full_name AS "fullName", id_number AS "idNumber", date_of_birth AS "dateOfBirth", gender, address, photos`;
const Range = z.object({ start: Instant, end: Instant }).refine(r => +r.end - +r.start >= 30 * 60_000 && +r.end - +r.start <= 60 * 86_400_000, '!Giờ ra phải sau giờ vào ít nhất 30 phút, tối đa 60 ngày.');
const ListQuery = z.object({
  from: Instant.optional(), to: Instant.optional(),
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  offset: z.coerce.number().int().min(0).default(0),
});
const GuestInput = z.object({
  fullName: z.string().trim().max(100), idNumber: z.string().trim().max(20), dateOfBirth: Day.nullable(),
  gender: z.string().trim().max(10), address: z.string().trim().max(300),
}).partial();

@Controller()
export class BookingsController {
  constructor(@Inject(BookingsService) private readonly bookings: BookingsService) {}

  /** With from/to: everything touching that window (calendar). Without: newest first, 50 a page. */
  @Get('bookings')
  async list(@Query(new Zod(ListQuery)) q: z.infer<typeof ListQuery>) {
    const window = q.from && q.to;
    return (await pool.query(
      `SELECT ${BOOKING_COLS}, (SELECT count(*)::int FROM guests g WHERE g.booking_id=b.id) AS "guestCount" FROM ${BOOKING_FROM}
       WHERE b.deleted_at IS NULL AND ($1::timestamptz IS NULL OR b.blocked_until>$1) AND ($2::timestamptz IS NULL OR b.start_at<$2)
         AND ($3::text IS NULL OR b.status=$3)
         AND ($4::text IS NULL OR concat_ws(' ', b.customer_name, b.phone, r.name, r.code, '#'||b.id) ILIKE '%'||$4||'%'
              OR EXISTS (SELECT 1 FROM guests g WHERE g.booking_id=b.id AND concat_ws(' ', g.full_name, g.id_number) ILIKE '%'||$4||'%'))
       ORDER BY b.start_at DESC, b.id DESC LIMIT $5 OFFSET $6`,
      [q.from, q.to, q.status, q.q?.replace(/[\\%_]/g, '\\$&') || null, window ? 2000 : 50, q.offset])).rows;
  }

  @Get('bookings/:id')
  async one(@Param('id', Id) id: number) {
    const b = (await pool.query(`SELECT ${BOOKING_COLS} FROM ${BOOKING_FROM} WHERE b.id=$1 AND b.deleted_at IS NULL`, [id])).rows[0];
    if (!b) throw new NotFoundException('Không tìm thấy booking.');
    const guests = (await pool.query(`SELECT ${GUEST_COLS} FROM guests WHERE booking_id=$1 ORDER BY id`, [id])).rows;
    return { ...b, lines: quote(b.start, b.end, b.rates).lines, guests };
  }

  @Post('bookings')
  async create(@Body(new Zod(CreateBooking)) input: z.infer<typeof CreateBooking>, @Me() me: User) {
    return this.one(await this.bookings.run({ op: 'create', input, actor: me.username, userId: me.id }));
  }

  @Patch('bookings/:id')
  async update(@Param('id', Id) id: number, @Body(new Zod(UpdateBooking)) input: z.infer<typeof UpdateBooking>, @Me() me: User) {
    return this.one(await this.bookings.run({ op: 'update', id, input, actor: me.username, userId: me.id }));
  }

  @Delete('bookings/:id')
  @HttpCode(204)
  async remove(@Param('id', Id) id: number, @Me() me: User) {
    await this.bookings.run({ op: 'remove', id, actor: me.username, userId: me.id });
  }

  /** Free rooms and their price for a stay. bookingId: re-quote an existing booking at the price it was sold for. */
  @Get('availability')
  async availability(@Query(new Zod(z.object({ start: z.string(), end: z.string(), bookingId: z.coerce.number().int().optional() }))) raw: { start: string; end: string; bookingId?: number }) {
    const { start, end } = new Zod(Range).transform(raw);
    const [rooms, busy, own] = await Promise.all([
      pool.query(`SELECT ${ROOM_COLS} FROM rooms WHERE deleted_at IS NULL ORDER BY code`),
      conflicts(start, end, undefined, raw.bookingId),
      raw.bookingId ? pool.query('SELECT room_id, rates FROM bookings WHERE id=$1', [raw.bookingId]) : null,
    ]);
    const mine = own?.rows[0];
    return rooms.rows.map(r => {
      const hits = busy.filter(b => b.roomId === r.id);
      return { roomId: r.id, code: r.code, name: r.name, available: !hits.length, conflicts: hits, ...quote(start, end, mine?.room_id === r.id ? mine.rates : r.rates) };
    });
  }

  /** Saves the photos, reads each card and files it under the matching guest. */
  @Post('bookings/:id/id-photos')
  @UseInterceptors(FilesInterceptor('files', 6, upload))
  async idPhotos(@Param('id', Id) id: number, @UploadedFiles() files: Express.Multer.File[], @Me() me: User) {
    if (!files?.length) throw new BadRequestException('Chưa chọn ảnh.');
    await this.one(id);
    const results: { source: 'qr' | 'ocr' | null }[] = [];
    for (const f of files) {
      const key = await putImage('id-cards', String(id), f.buffer);
      const read = await readIdCard(f.buffer).catch(e => (console.error('Không đọc được CCCD:', e.message), null));
      const c = read?.card;
      await write(me.username, async db => {
        const same = c && (await db.query('SELECT id FROM guests WHERE booking_id=$1 AND id_number=$2 FOR UPDATE', [id, c.idNumber])).rows[0];
        if (same)
          // the back of a card only fills what the front did not give
          await db.query(
            `UPDATE guests SET photos=photos||$2::text, full_name=coalesce(nullif(full_name,''),$3), date_of_birth=coalesce(date_of_birth,$4), gender=coalesce(nullif(gender,''),$5), address=coalesce(nullif(address,''),$6) WHERE id=$1`,
            [same.id, key, c.fullName, c.dateOfBirth, c.gender, c.address]);
        else
          await db.query('INSERT INTO guests (booking_id, full_name, id_number, date_of_birth, gender, address, photos) VALUES ($1,$2,$3,$4,$5,$6,$7)',
            [id, c?.fullName ?? '', c?.idNumber ?? '', c?.dateOfBirth ?? null, c?.gender ?? '', c?.address ?? '', [key]]);
        if (c?.fullName) await db.query(`UPDATE bookings SET customer_name=$2 WHERE id=$1 AND customer_name=''`, [id, c.fullName]);
      });
      results.push({ source: read?.source ?? null });
    }
    return { results, booking: await this.one(id) };
  }

  @Patch('guests/:id')
  async updateGuest(@Param('id', Id) id: number, @Body(new Zod(GuestInput)) g: z.infer<typeof GuestInput>, @Me() me: User) {
    const r = await write(me.username, db => db.query(
      `UPDATE guests SET full_name=coalesce($2,full_name), id_number=coalesce($3,id_number), date_of_birth=CASE WHEN $4 THEN $5::date ELSE date_of_birth END,
         gender=coalesce($6,gender), address=coalesce($7,address) WHERE id=$1 RETURNING ${GUEST_COLS}`,
      [id, g.fullName, g.idNumber, g.dateOfBirth !== undefined, g.dateOfBirth ?? null, g.gender, g.address]));
    if (!r.rowCount) throw new NotFoundException('Không tìm thấy khách.');
    return r.rows[0];
  }

  @Delete('guests/:id')
  @HttpCode(204)
  async removeGuest(@Param('id', Id) id: number, @Me() me: User) {
    const r = await write(me.username, db => db.query('DELETE FROM guests WHERE id=$1', [id]));
    if (!r.rowCount) throw new NotFoundException('Không tìm thấy khách.');
  }
}
