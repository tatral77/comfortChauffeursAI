import { Controller, Get, Global, Module, NotFoundException, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { STORAGE_ADAPTER, StorageAdapter } from './storage.adapter';
import { LocalStorageAdapter } from './local-storage.adapter';
import { DatabaseStorageAdapter } from './db-storage.adapter';
import { DatabaseService } from '../database/database.service';
import { ScannerService } from './scanner.service';
import { Inject } from '@nestjs/common';

/**
 * Files (compliance documents, vehicle photos) are kept in the database so they survive redeploys, unless LOCAL_STORAGE_DIR is set
 * (point it at a persistent volume to keep them on disk instead).
 */
export function createStorageAdapter(db: DatabaseService): StorageAdapter {
  return process.env.LOCAL_STORAGE_DIR ? new LocalStorageAdapter() : new DatabaseStorageAdapter(db);
}

/**
 * Serves stored objects through unguessable HMAC-signed, expiring links.
 */
@Controller('api/v1/storage')
export class StorageController {
  constructor(@Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter) {}

  @Public()
  @SkipThrottle()
  @Get('local/:token')
  async download(@Param('token') token: string, @Res() res: Response) {
    if (!(this.storage instanceof LocalStorageAdapter)) throw new NotFoundException();
    const claim = this.storage.verifyToken(token);
    if (!claim) throw new NotFoundException();
    const data = await this.storage.get(claim.key);
    if (!data) throw new NotFoundException();

    const isPdf = data.subarray(0, 5).toString('latin1') === '%PDF-';
    const isPng = data[0] === 0x89;
    res.setHeader('Content-Type', isPdf ? 'application/pdf' : isPng ? 'image/png' : 'image/jpeg');
    res.setHeader('Content-Disposition', `attachment; filename="${claim.filename.replace(/[^\w.\- ]/g, '_')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.send(data);
  }
}

@Global()
@Module({
  controllers: [StorageController],
  providers: [{ provide: STORAGE_ADAPTER, useFactory: createStorageAdapter, inject: [DatabaseService] }, ScannerService],
  exports: [STORAGE_ADAPTER, ScannerService]
})
export class StorageModule {}
