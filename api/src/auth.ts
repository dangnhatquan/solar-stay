import { randomBytes } from 'node:crypto';
import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, Get, HttpCode, HttpException, Injectable, Post, Req, Res, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { pool, write } from './db.js';
import { AuthedRequest, Me, User, Zod } from './http.js';
import { checkPassword, hashPassword } from './password.js';
import { redis } from './redis.js';

const TTL = 14 * 24 * 3600;
const COOKIE = 'sid';
export const Public = () => SetMetadata('public', true);

const tokenOf = (req: Request) => /(?:^|; )sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
const cookie = (req: Request) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/' }) as const;

@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    if (Reflect.getMetadata('public', ctx.getHandler())) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = tokenOf(req);
    const raw = token && (await redis.get(`session:${token}`));
    if (raw) {
      const [id, version] = raw.split(':');
      // session_version changes with the password, so old logins stop working at once
      const u = (await pool.query('SELECT id, username, display_name AS "displayName" FROM users WHERE id=$1 AND session_version=$2 AND active', [id, version])).rows[0];
      if (u) {
        req.user = u;
        req.token = token!;
        return true;
      }
    }
    throw new UnauthorizedException('Phiên đăng nhập đã hết, hãy đăng nhập lại.');
  }
}

const Login = z.object({ username: z.string().trim().toLowerCase().min(1).max(60), password: z.string().min(1).max(200) });
const ChangePassword = z.object({ current: z.string().min(1).max(200), next: z.string().min(8, '!Mật khẩu mới cần ít nhất 8 ký tự.').max(200) });
const dummy = hashPassword('x');

async function openSession(req: Request, res: Response, id: number, version: number) {
  const token = randomBytes(32).toString('base64url');
  await redis.set(`session:${token}`, `${id}:${version}`, 'EX', TTL);
  res.cookie(COOKIE, token, { ...cookie(req), maxAge: TTL * 1000 });
}

@Controller('auth')
export class AuthController {
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body(new Zod(Login)) b: z.infer<typeof Login>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const key = `login:${b.username}:${req.ip}`;
    const tries = await redis.incr(key);
    if (tries === 1) await redis.expire(key, 900);
    if (tries > 10) throw new HttpException('Sai quá nhiều lần. Thử lại sau 15 phút.', 429);
    const u = (await pool.query('SELECT * FROM users WHERE username=$1 AND active', [b.username])).rows[0];
    const ok = await checkPassword(b.password, u?.password_hash ?? (await dummy));
    if (!u || !ok) throw new UnauthorizedException('Sai tên đăng nhập hoặc mật khẩu.');
    await redis.del(key);
    await openSession(req, res, u.id, u.session_version);
    return { id: u.id, username: u.username, displayName: u.display_name };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await redis.del(`session:${req.token}`);
    res.clearCookie(COOKIE, cookie(req));
  }

  @Get('me')
  me(@Me() me: User) {
    return me;
  }

  @Post('password')
  @HttpCode(204)
  async password(@Body(new Zod(ChangePassword)) b: z.infer<typeof ChangePassword>, @Me() me: User, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const u = (await pool.query('SELECT password_hash FROM users WHERE id=$1', [me.id])).rows[0];
    if (!(await checkPassword(b.current, u.password_hash))) throw new BadRequestException('Mật khẩu hiện tại không đúng.');
    const hash = await hashPassword(b.next);
    const r = await write(me.username, db => db.query('UPDATE users SET password_hash=$2, session_version=session_version+1 WHERE id=$1 RETURNING session_version', [me.id, hash]));
    await openSession(req, res, me.id, r.rows[0].session_version);
  }
}
