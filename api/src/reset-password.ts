// docker compose exec api npm run reset-password -- <username> <mật khẩu mới>
import { pool, write } from './db.js';
import { hashPassword } from './password.js';

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 8) {
  console.error('Cách dùng: reset-password <username> <mật khẩu mới, ít nhất 8 ký tự>');
  process.exit(1);
}
const hash = await hashPassword(password);
const r = await write('dòng lệnh', db => db.query('UPDATE users SET password_hash=$2, session_version=session_version+1, active=true WHERE username=$1', [username, hash]));
console.log(r.rowCount ? `Đã đổi mật khẩu cho ${username}.` : `Không có tài khoản ${username}.`);
await pool.end();
process.exitCode = r.rowCount ? 0 : 1;
