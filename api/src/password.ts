import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}

export async function checkPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(':').map(x => Buffer.from(x, 'hex'));
  return timingSafeEqual(await scrypt(pw, salt, 64), hash);
}
