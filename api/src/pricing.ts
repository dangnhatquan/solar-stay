import { z } from 'zod';

const vnd = z.number().int().min(0).max(100_000_000);
export const Rates = z.object({ h3: vnd, h5: vnd, overnight: vnd, day: vnd, extra: vnd });
export type Rates = z.infer<typeof Rates>;
export type Quote = { total: number; lines: { label: string; amount: number }[] };

export const DEFAULT_RATES: Rates = { h3: 180_000, h5: 250_000, overnight: 350_000, day: 550_000, extra: 50_000 };
export const DEFAULT_LATER_RATES: Rates = { h3: 210_000, h5: 300_000, overnight: 400_000, day: 700_000, extra: 50_000 };

const HOUR = 3_600_000, DAY = 24 * HOUR;
const VN = 7 * HOUR; // Việt Nam has no daylight saving time
/** Midnight in Việt Nam of the day containing t. */
export const vnMidnight = (t: number) => Math.floor((t + VN) / DAY) * DAY - VN;
/** Billable hours, in half-hour steps. */
const hours = (ms: number) => Math.max(0, Math.ceil(ms / (HOUR / 2)) / 2);
const text = (h: number) => String(h).replace('.', ',');

/**
 * Hourly stays: nearest smaller combo + extra hours × hourly price, but never more
 * than the next combo up (4,5 giờ must not cost more than 5 giờ).
 * Overnight (21h–9h) and full day (14h–12h) are used when they come out cheaper;
 * hours outside their window are charged as extra hours.
 */
export function quote(start: Date, end: Date, r: Rates): Quote {
  const s = +start, e = +end;
  const options: Quote[] = [];
  const add = (label: string, price: number, extra: number) =>
    options.push({
      total: price + extra * r.extra,
      lines: [{ label, amount: price }, ...(extra ? [{ label: `Thêm ${text(extra)} giờ`, amount: extra * r.extra }] : [])],
    });

  const h = hours(e - s);
  if (h < 5) {
    add('Combo 3 giờ', r.h3, Math.max(0, h - 3));
    if (h > 3) add('Combo 5 giờ', r.h5, 0);
  } else add('Combo 5 giờ', r.h5, h - 5);

  for (let d = vnMidnight(s) - DAY; d < e; d += DAY) {
    const from = d + 21 * HOUR, to = d + 33 * HOUR;
    if (from < e && to > s) add('Qua đêm', r.overnight, hours(from - s) + hours(e - to));
    for (let n = 1; d + (n - 1) * DAY < e; n++) {
      const from = d + 14 * HOUR, to = d + n * DAY + 12 * HOUR;
      if (from < e && to > s) add(n > 1 ? `Cả ngày × ${n}` : 'Cả ngày', r.day * n, hours(from - s) + hours(e - to));
    }
  }
  return options.reduce((a, b) => (b.total < a.total ? b : a));
}
