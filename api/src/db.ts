import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from './config.js';
import { hashPassword } from './password.js';
import { DEFAULT_LATER_RATES, DEFAULT_RATES } from './pricing.js';

pg.types.setTypeParser(1082, v => v); // keep DATE as 'YYYY-MM-DD'

export const pool = new pg.Pool({ connectionString: config.databaseUrl });
export type Db = Pick<pg.PoolClient, 'query'>;

/** All writes run here: the audit trigger reads the actor set on the transaction. */
export async function write<T>(actor: string, fn: (db: Db) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('app.actor', $1, true)`, [actor]);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export async function migrate(dir = 'migrations') {
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(7201)');
    await c.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    const done = new Set((await c.query('SELECT name FROM migrations')).rows.map(r => r.name));
    for (const f of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(await readFile(`${dir}/${f}`, 'utf8'));
        await c.query('INSERT INTO migrations VALUES ($1)', [f]);
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(7201)');
    c.release();
  }
}

const ROOMS = [
  ['101', 'Glow', ['Máy chiếu', 'Máy lạnh', 'Đèn cam', 'Tủ quần áo']],
  ['102', 'Dawn', ['Máy chiếu', 'Máy lạnh', 'Đèn cam', 'Đèn hắt trần']],
  ['201', 'Sunset', ['Máy chiếu', 'Máy lạnh', 'Tranh cam', 'Tủ quần áo']],
  ['202', 'Sunny', ['Máy chiếu', 'Máy lạnh', 'Đèn cam', 'Bàn trang điểm']],
] as const;

/** Runs once on an empty database. SEED_ADMINS is "user:password,user:password". */
export async function seed(admins = process.env.SEED_ADMINS ?? '') {
  await write('hệ thống', async db => {
    if (!(await db.query('SELECT 1 FROM users LIMIT 1')).rowCount) {
      if (!admins) throw new Error('Database trống mà chưa có SEED_ADMINS');
      for (const a of admins.split(',')) {
        const i = a.indexOf(':');
        const user = a.slice(0, i).trim(), pw = a.slice(i + 1);
        if (i < 1 || !pw) throw new Error('SEED_ADMINS sai dạng, cần user:password,user:password');
        await db.query('INSERT INTO users (username, display_name, password_hash) VALUES ($1, $1, $2)', [user, await hashPassword(pw)]);
      }
    }
    if (!(await db.query('SELECT 1 FROM rooms LIMIT 1')).rowCount)
      for (const [code, name, amenities] of ROOMS)
        await db.query('INSERT INTO rooms (code, name, amenities, rates, later_rates) VALUES ($1,$2,$3,$4,$5)', [code, name, amenities, DEFAULT_RATES, DEFAULT_LATER_RATES]);
  });
}
