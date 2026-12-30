import 'reflect-metadata';
import { Controller, Get, Module, NotFoundException, Param, Res } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { AdminsController } from './admins.js';
import { AuthController, AuthGuard, Public } from './auth.js';
import { BookingsController } from './bookings.js';
import { BookingsService } from './bookings.service.js';
import { DashboardController } from './dashboard.js';
import { migrate, pool, seed } from './db.js';
import { Zod } from './http.js';
import { redis } from './redis.js';
import { RoomsController } from './rooms.js';
import { Bucket, BUCKETS, ensureBuckets, getImage } from './storage.js';

@Controller()
class FilesController {
  @Public()
  @Get('health')
  async health() {
    await Promise.all([pool.query('SELECT 1'), redis.ping()]);
    return { ok: true };
  }

  @Get('files/:bucket/:folder/:name')
  async file(@Param('bucket', new Zod(z.enum(BUCKETS))) bucket: Bucket, @Param('folder') folder: string, @Param('name') name: string, @Res() res: Response) {
    const stream = await getImage(bucket, `${folder}/${name}`).catch(e => { throw e.name === 'NoSuchKey' ? new NotFoundException('Không tìm thấy ảnh.') : e; });
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': bucket === 'rooms' ? 'private, max-age=31536000, immutable' : 'private, no-store' });
    stream.on('error', () => res.destroy()).pipe(res);
  }
}

@Module({
  controllers: [FilesController, AuthController, AdminsController, RoomsController, BookingsController, DashboardController],
  providers: [BookingsService, { provide: APP_GUARD, useClass: AuthGuard }],
})
class AppModule {}

export async function createApp() {
  await migrate();
  await seed();
  await ensureBuckets();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
  app.setGlobalPrefix('api');
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // guest data passes through Netlify and Cloudflare: neither may keep a copy
  app.use((_: unknown, res: Response, next: () => void) => { res.set('Cache-Control', 'private, no-store'); next(); });
  app.enableShutdownHooks();
  return app;
}
