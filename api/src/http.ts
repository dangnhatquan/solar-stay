import { BadRequestException, createParamDecorator, ExecutionContext, Injectable, PipeTransform } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';

export type User = { id: number; username: string; displayName: string };
export type AuthedRequest = Request & { user: User; token: string };

export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user);

@Injectable()
export class Zod<S extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: S) {}
  transform(v: unknown): z.infer<S> {
    const r = this.schema.safeParse(v);
    if (r.success) return r.data;
    const i = r.error.issues[0];
    throw new BadRequestException(i.code === 'custom' || i.message.startsWith('!') ? i.message.replace(/^!/, '') : `Dữ liệu không hợp lệ: ${i.path.join('.') || 'nội dung gửi lên'}`);
  }
}

export const Id = new Zod(z.coerce.number().int().positive().max(2_147_483_647));
export const Instant = z.iso.datetime({ offset: true }).transform(s => new Date(s));
export const Day = z.iso.date();
export const upload = { limits: { fileSize: 20 * 1024 * 1024 } };
