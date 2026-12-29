import { HttpException, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { z } from 'zod';
import { config } from './config.js';
import { Db, pool, write } from './db.js';
import { Instant } from './http.js';
import { quote, Rates } from './pricing.js';

export const STATUSES = ['new', 'deposited', 'checked_in', 'completed', 'cancelled'] as const;
export type Status = (typeof STATUSES)[number];
/** One step back is allowed so a wrong tap can be undone. */
const NEXT: Record<Status, Status[]> = {
  new: ['deposited', 'checked_in', 'cancelled'],
  deposited: ['new', 'checked_in', 'cancelled'],
  checked_in: ['deposited', 'completed', 'cancelled'],
  completed: ['checked_in'],
  cancelled: ['new'],
};

const Text = (max: number) => z.string().trim().max(max);
const Fields = z.object({
  roomId: z.number().int().positive(),
  start: Instant,
  end: Instant,
  customerName: Text(100),
  phone: Text(20),
  note: Text(1000),
  deposit: z.number().int().min(0).max(100_000_000),
  status: z.enum(STATUSES),
});
export const CreateBooking = Fields.partial().required({ roomId: true, start: true, end: true })
  .refine(b => !b.status || ['new', 'deposited', 'checked_in'].includes(b.status), '!Booking mới chỉ có thể là Mới, Đã cọc hoặc Đang ở.');
export const UpdateBooking = Fields.partial();

type Input = z.infer<typeof UpdateBooking>;
type Command = { actor: string; userId: number } & ({ op: 'create'; input: Input } | { op: 'update'; id: number; input: Input } | { op: 'remove'; id: number });
type Result = { ok: true; id: number } | { ok: false; status: number; message: string };

const fail = (status: number, message: string): never => { throw new HttpException(message, status); };
const fmt = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

export const BOOKING_COLS = `b.id, b.room_id AS "roomId", r.code AS "roomCode", r.name AS "roomName", b.customer_name AS "customerName", b.phone, b.note,
  b.start_at AS "start", b.end_at AS "end", b.blocked_until AS "blockedUntil", b.status, b.total, b.deposit, b.rates, b.created_at AS "createdAt", u.display_name AS "createdBy"`;
export const BOOKING_FROM = 'bookings b JOIN rooms r ON r.id=b.room_id JOIN users u ON u.id=b.created_by';

/**
 * Every booking write goes through one Redis queue and is processed one at a time,
 * so two admins (or two taps) racing for a room get a clear first and second.
 * The exclusion constraint in Postgres still rejects overlaps if the queue is ever bypassed.
 */
@Injectable()
export class BookingsService implements OnApplicationShutdown {
  private readonly connection = { url: config.redisUrl, maxRetriesPerRequest: null };
  private readonly queue = new Queue('booking-writes', { connection: this.connection });
  private readonly events = new QueueEvents('booking-writes', { connection: this.connection });
  private readonly worker = new Worker<Command, Result>('booking-writes', job => this.process(job.data), { connection: this.connection, concurrency: 1 });

  async onApplicationShutdown() {
    await this.worker.close();
    await this.events.close();
    await this.queue.close();
  }

  async run(cmd: Command): Promise<number> {
    await this.events.waitUntilReady();
    // removed as soon as done: jobs hold guest names and phone numbers
    const job = await this.queue.add(cmd.op, cmd, { removeOnComplete: true, removeOnFail: true });
    let r: Result;
    try {
      r = await job.waitUntilFinished(this.events, 15_000);
    } catch {
      return fail(503, 'Hệ thống đang bận. Hãy tải lại lịch để xem booking đã lưu chưa rồi thử lại.');
    }
    return r.ok ? r.id : fail(r.status, r.message);
  }

  private async process(c: Command): Promise<Result> {
    try {
      const id = await write(c.actor, db =>
        c.op === 'create' ? this.save(db, null, c.input, c.userId) : c.op === 'update' ? this.save(db, c.id, c.input, c.userId) : this.remove(db, c.id));
      return { ok: true, id };
    } catch (e: any) {
      if (e instanceof HttpException) return { ok: false, status: e.getStatus(), message: e.message };
      if (e.code === '23P01') return { ok: false, status: 409, message: await this.explainConflict(c) };
      console.error(e);
      return { ok: false, status: 500, message: 'Lỗi hệ thống, chưa lưu được booking.' };
    }
  }

  private async save(db: Db, id: number | null, input: Input, userId: number) {
    const old = id === null ? null : (await db.query('SELECT * FROM bookings WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id])).rows[0];
    if (id !== null && !old) fail(404, 'Không tìm thấy booking.');

    const roomId: number = input.roomId ?? old.room_id;
    const room = (await db.query('SELECT rates FROM rooms WHERE id=$1 AND deleted_at IS NULL', [roomId])).rows[0];
    if (!room && roomId !== old?.room_id) fail(404, 'Không tìm thấy phòng.');

    // job data went through JSON, so dates arrive as strings
    const start = new Date(input.start ?? old.start_at), end = new Date(input.end ?? old.end_at);
    const status: Status = input.status ?? old?.status ?? 'new';
    const deposit: number = input.deposit ?? old?.deposit ?? 0;
    const moved = !old || +start !== +old.start_at || +end !== +old.end_at || roomId !== old.room_id;

    if (+end - +start < 30 * 60_000) fail(400, 'Giờ ra phải sau giờ vào ít nhất 30 phút.');
    if (+end - +start > 60 * 86_400_000) fail(400, 'Booking dài tối đa 60 ngày.');
    if (old && status !== old.status && !NEXT[old.status as Status].includes(status)) fail(400, 'Không thể chuyển sang trạng thái này.');
    if (old && moved && ['completed', 'cancelled'].includes(old.status)) fail(400, 'Booking đã xong hoặc đã hủy thì không đổi giờ, đổi phòng được.');
    if (status === 'deposited' && !deposit) fail(400, 'Hãy nhập số tiền cọc.');

    // price is fixed at booking time; only moving to another room takes that room's current price
    const rates: Rates = old && roomId === old.room_id ? old.rates : room.rates;
    const total = moved ? quote(start, end, rates).total : old.total;

    let blockedUntil = +end + config.cleaningMs;
    if (status === 'completed') {
      // guest left early: free the room once it is cleaned. Keep the first check-out time on later edits.
      blockedUntil = old.status === 'completed' ? +old.blocked_until : Math.max(+start, Math.min(blockedUntil, Date.now() + config.cleaningMs));
    }

    const v = [roomId, input.customerName ?? old?.customer_name ?? '', input.phone ?? old?.phone ?? '', input.note ?? old?.note ?? '', start, end, new Date(blockedUntil), status, rates, total, deposit];
    const r = old
      ? await db.query('UPDATE bookings SET room_id=$1, customer_name=$2, phone=$3, note=$4, start_at=$5, end_at=$6, blocked_until=$7, status=$8, rates=$9, total=$10, deposit=$11 WHERE id=$12 RETURNING id', [...v, id])
      : await db.query('INSERT INTO bookings (room_id, customer_name, phone, note, start_at, end_at, blocked_until, status, rates, total, deposit, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id', [...v, userId]);
    return r.rows[0].id as number;
  }

  /** Hidden, not erased: guest photos and the money trail stay available for reconciliation. */
  private async remove(db: Db, id: number) {
    const r = await db.query('UPDATE bookings SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL', [id]);
    if (!r.rowCount) fail(404, 'Không tìm thấy booking.');
    return id;
  }

  private async explainConflict(c: Command) {
    if (c.op === 'remove') return 'Phòng đã có khách trong khung giờ này.';
    const old = c.op === 'update' ? (await pool.query('SELECT * FROM bookings WHERE id=$1', [c.id])).rows[0] : null;
    const hit = (await conflicts(new Date(c.input.start ?? old.start_at), new Date(c.input.end ?? old.end_at), c.input.roomId ?? old.room_id, old?.id))[0];
    return hit
      ? `Phòng ${hit.roomName} ${hit.roomCode} đã có booking ${fmt.format(hit.start)} đến ${fmt.format(hit.end)}, dọn xong lúc ${fmt.format(hit.blockedUntil)}.`
      : 'Phòng đã có khách trong khung giờ này.';
  }
}

export type Conflict = { id: number; roomId: number; roomCode: string; roomName: string; start: Date; end: Date; blockedUntil: Date };
/** Bookings that make a stay impossible, counting cleaning time after both. */
export async function conflicts(start: Date, end: Date, roomId?: number, exceptId?: number): Promise<Conflict[]> {
  return (await pool.query(
    `SELECT b.id, b.room_id AS "roomId", r.code AS "roomCode", r.name AS "roomName", b.start_at AS "start", b.end_at AS "end", b.blocked_until AS "blockedUntil"
     FROM bookings b JOIN rooms r ON r.id=b.room_id
     WHERE b.status<>'cancelled' AND b.deleted_at IS NULL AND tstzrange(b.start_at, b.blocked_until) && tstzrange($1, $2)
       AND ($3::int IS NULL OR b.room_id=$3) AND ($4::int IS NULL OR b.id<>$4)
     ORDER BY b.start_at`, [start, new Date(+end + config.cleaningMs), roomId, exceptId])).rows;
}
