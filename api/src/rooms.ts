import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { pool, write } from './db.js';
import { Id, Me, upload, User, Zod } from './http.js';
import { DEFAULT_LATER_RATES, DEFAULT_RATES, Rates } from './pricing.js';
import { putImage } from './storage.js';

export const ROOM_COLS = `id, code, name, checkin_guide AS "checkinGuide", board_title AS "boardTitle", rates, later_rates AS "laterRates", amenities, photos`;

const Fields = z.object({
  code: z.string().trim().min(1).max(10),
  name: z.string().trim().min(1).max(40),
  checkinGuide: z.string().max(5000),
  boardTitle: z.string().trim().max(30),
  rates: Rates,
  laterRates: Rates.nullable(),
  amenities: z.array(z.string().trim().min(1).max(18)).max(4),
});
const Create = Fields.partial().required({ code: true, name: true });
const Update = Fields.partial().extend({ ratesForAll: z.boolean().optional() });
const Slot = new Zod(z.coerce.number().int().min(0).max(4));

const duplicate = (e: any): never => {
  if (e.code === '23505') throw new ConflictException('Số phòng này đã có rồi.');
  throw e;
};

@Controller('rooms')
export class RoomsController {
  @Get()
  async list() {
    return (await pool.query(`SELECT ${ROOM_COLS} FROM rooms WHERE deleted_at IS NULL ORDER BY code`)).rows;
  }

  @Post()
  async create(@Body(new Zod(Create)) b: z.infer<typeof Create>, @Me() me: User) {
    return write(me.username, async db => (await db.query(
      `INSERT INTO rooms (code, name, checkin_guide, board_title, rates, later_rates, amenities) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${ROOM_COLS}`,
      [b.code, b.name, b.checkinGuide ?? '', b.boardTitle ?? 'Giá khai trương', b.rates ?? DEFAULT_RATES, b.laterRates === undefined ? DEFAULT_LATER_RATES : b.laterRates, b.amenities ?? []])).rows[0]).catch(duplicate);
  }

  @Patch(':id')
  async update(@Param('id', Id) id: number, @Body(new Zod(Update)) b: z.infer<typeof Update>, @Me() me: User) {
    return write(me.username, async db => {
      const r = await db.query(
        `UPDATE rooms SET code=coalesce($2,code), name=coalesce($3,name), checkin_guide=coalesce($4,checkin_guide), board_title=coalesce($5,board_title),
           rates=coalesce($6,rates), later_rates=CASE WHEN $7 THEN $8::jsonb ELSE later_rates END, amenities=coalesce($9,amenities)
         WHERE id=$1 AND deleted_at IS NULL RETURNING ${ROOM_COLS}`,
        [id, b.code, b.name, b.checkinGuide, b.boardTitle, b.rates, b.laterRates !== undefined, b.laterRates ?? null, b.amenities]);
      if (!r.rowCount) throw new NotFoundException('Không tìm thấy phòng.');
      if (b.ratesForAll)
        await db.query('UPDATE rooms r SET rates=s.rates, later_rates=s.later_rates, board_title=s.board_title FROM rooms s WHERE s.id=$1 AND r.id<>$1 AND r.deleted_at IS NULL', [id]);
      return r.rows[0];
    }).catch(duplicate);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', Id) id: number, @Me() me: User) {
    await write(me.username, async db => {
      const busy = await db.query(`SELECT 1 FROM bookings WHERE room_id=$1 AND deleted_at IS NULL AND status IN ('new','deposited','checked_in') LIMIT 1`, [id]);
      if (busy.rowCount) throw new ConflictException('Phòng còn booking chưa xong. Hãy hoàn thành, hủy hoặc chuyển phòng trước.');
      const r = await db.query('UPDATE rooms SET deleted_at=now() WHERE id=$1 AND deleted_at IS NULL', [id]);
      if (!r.rowCount) throw new NotFoundException('Không tìm thấy phòng.');
    });
  }

  @Post(':id/photos/:slot')
  @UseInterceptors(FileInterceptor('file', upload))
  async setPhoto(@Param('id', Id) id: number, @Param('slot', Slot) slot: number, @UploadedFile() file: Express.Multer.File, @Me() me: User) {
    if (!file) throw new BadRequestException('Chưa chọn ảnh.');
    return this.savePhoto(id, slot, await putImage('rooms', String(id), file.buffer), me);
  }

  @Delete(':id/photos/:slot')
  removePhoto(@Param('id', Id) id: number, @Param('slot', Slot) slot: number, @Me() me: User) {
    return this.savePhoto(id, slot, null, me);
  }

  private savePhoto(id: number, slot: number, key: string | null, me: User) {
    return write(me.username, async db => {
      const r = await db.query(`UPDATE rooms SET photos=jsonb_set(photos, ARRAY[$2::text], $3::jsonb) WHERE id=$1 AND deleted_at IS NULL RETURNING ${ROOM_COLS}`, [id, String(slot), JSON.stringify(key)]);
      if (!r.rowCount) throw new NotFoundException('Không tìm thấy phòng.');
      return r.rows[0];
    });
  }
}
