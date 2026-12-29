import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import { z } from 'zod';
import { pool, write } from './db.js';
import { Id, Me, User, Zod } from './http.js';

const COLS = 'id, username, display_name AS "displayName", active, created_at AS "createdAt"';
const Patch_ = z.object({ displayName: z.string().trim().min(1).max(60).optional(), active: z.boolean().optional() });
const AuditQuery = z.object({
  entity: z.enum(['users', 'rooms', 'bookings', 'guests', 'revenue_targets']).optional(),
  entityId: z.coerce.number().int().optional(),
  beforeId: z.coerce.number().int().optional(),
});

@Controller()
export class AdminsController {
  @Get('admins')
  async list() {
    return (await pool.query(`SELECT ${COLS} FROM users ORDER BY id`)).rows;
  }

  @Patch('admins/:id')
  async update(@Param('id', Id) id: number, @Body(new Zod(Patch_)) b: z.infer<typeof Patch_>, @Me() me: User) {
    if (id === me.id && b.active === false) throw new BadRequestException('Bạn không thể tự khóa tài khoản của mình.');
    const r = await write(me.username, db =>
      db.query(`UPDATE users SET display_name=coalesce($2,display_name), active=coalesce($3,active) WHERE id=$1 RETURNING ${COLS}`, [id, b.displayName, b.active]));
    if (!r.rowCount) throw new NotFoundException('Không tìm thấy tài khoản.');
    return r.rows[0];
  }

  @Get('audit')
  async audit(@Query(new Zod(AuditQuery)) q: z.infer<typeof AuditQuery>) {
    return (await pool.query(
      `SELECT id::int, at, actor, action, entity, entity_id AS "entityId", before, after FROM audit_logs
       WHERE ($1::text IS NULL OR entity=$1) AND ($2::int IS NULL OR entity_id=$2) AND ($3::bigint IS NULL OR id<$3)
       ORDER BY id DESC LIMIT 50`, [q.entity, q.entityId, q.beforeId])).rows;
  }
}
