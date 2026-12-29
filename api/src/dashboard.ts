import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { BOOKING_COLS, BOOKING_FROM } from './bookings.service.js';
import { pool, write } from './db.js';
import { Day, Me, User, Zod } from './http.js';

const Range = z.object({ from: Day, to: Day })
  .refine(r => r.from <= r.to, '!Ngày bắt đầu phải trước ngày kết thúc.')
  .refine(r => +new Date(r.to) - +new Date(r.from) <= 366 * 86_400_000, '!Chọn tối đa một năm.');
const Month = new Zod(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, '!Tháng không hợp lệ.'));
const target = z.number().int().min(0).max(1_000_000_000);
const Kpi = z.object({ phase1: target, phase2: target });

@Controller('dashboard')
export class DashboardController {
  /** What every room is doing right now, and who comes next. */
  @Get('live')
  async live() {
    const [rooms, bookings] = await Promise.all([
      pool.query('SELECT id, code, name FROM rooms WHERE deleted_at IS NULL ORDER BY code'),
      pool.query(`SELECT ${BOOKING_COLS} FROM ${BOOKING_FROM} WHERE b.deleted_at IS NULL AND b.status<>'cancelled' AND (b.blocked_until>now() OR b.status='checked_in') AND b.start_at<now()+interval '7 days' ORDER BY b.start_at`),
    ]);
    const now = Date.now();
    return rooms.rows.map(r => {
      const mine = bookings.rows.filter(b => b.roomId === r.id);
      const inside = mine.find(b => b.status === 'checked_in');
      const waiting = mine.find(b => ['new', 'deposited'].includes(b.status) && +b.start <= now && +b.end > now);
      const cleaning = mine.find(b => +b.start <= now && +b.blockedUntil > now && (b.status === 'completed' || +b.end <= now));
      const current = inside ?? waiting ?? cleaning ?? null;
      const state = inside ? (+inside.end < now ? 'overdue' : 'occupied') : waiting ? 'waiting' : cleaning ? 'cleaning' : 'free';
      return { ...r, state, current, next: mine.find(b => +b.start > now && b !== current && b.status !== 'completed') ?? null };
    });
  }

  @Get('kpi/:month')
  async kpi(@Param('month', Month) month: string) {
    return (await pool.query('SELECT phase1, phase2 FROM revenue_targets WHERE month=$1', [month])).rows[0] ?? { phase1: 0, phase2: 0 };
  }

  @Put('kpi/:month')
  async setKpi(@Param('month', Month) month: string, @Body(new Zod(Kpi)) k: z.infer<typeof Kpi>, @Me() me: User) {
    return (await write(me.username, db => db.query(
      'INSERT INTO revenue_targets (month, phase1, phase2) VALUES ($1,$2,$3) ON CONFLICT (month) DO UPDATE SET phase1=$2, phase2=$3 RETURNING phase1, phase2', [month, k.phase1, k.phase2]))).rows[0];
  }

  /** Money counts on the check-in day. Earned = guest is in or has left; expected = still to come. */
  @Get('revenue')
  async revenue(@Query(new Zod(Range)) q: z.infer<typeof Range>) {
    const base = `FROM bookings b WHERE b.deleted_at IS NULL AND b.status<>'cancelled' AND (b.start_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN $1 AND $2`;
    const sums = `coalesce(sum(b.total) FILTER (WHERE b.status IN ('checked_in','completed')),0)::float8 AS earned,
      coalesce(sum(b.total) FILTER (WHERE b.status IN ('new','deposited')),0)::float8 AS expected, count(b.id)::int AS bookings`;
    const p = [q.from, q.to];
    const [days, rooms, use] = await Promise.all([
      pool.query(`SELECT d::date AS day, ${sums} FROM generate_series($1::date, $2::date, '1 day') d
        LEFT JOIN bookings b ON b.deleted_at IS NULL AND b.status<>'cancelled' AND (b.start_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date=d::date GROUP BY d ORDER BY d`, p),
      pool.query(`SELECT r.code, r.name, x.* FROM (SELECT b.room_id, ${sums} ${base} GROUP BY b.room_id) x JOIN rooms r ON r.id=x.room_id ORDER BY r.code`, p),
      // hours sold inside the range over hours available
      pool.query(`WITH w AS (SELECT $1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' AS f, ($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' AS t)
        SELECT coalesce(sum(extract(epoch FROM least(b.end_at,w.t)-greatest(b.start_at,w.f)))
          / nullif((SELECT count(*) FROM rooms WHERE deleted_at IS NULL)*extract(epoch FROM max(w.t)-max(w.f)),0),0)::float8 AS occupancy
        FROM w LEFT JOIN bookings b ON b.deleted_at IS NULL AND b.status<>'cancelled' AND b.start_at<w.t AND b.end_at>w.f`, p),
    ]);
    const total = (k: 'earned' | 'expected' | 'bookings') => days.rows.reduce((s, d) => s + d[k], 0);
    return { days: days.rows, rooms: rooms.rows, earned: total('earned'), expected: total('expected'), bookings: total('bookings'), occupancy: use.rows[0].occupancy };
  }
}
