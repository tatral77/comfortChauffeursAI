import { Controller, Get, Global, Module, NotFoundException, Param, Res } from '@nestjs/common';
import { Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { STORAGE_ADAPTER, StorageAdapter } from './storage.adapter';
import { SupabaseStorageAdapter } from './supabase-storage.adapter';
import { LocalStorageAdapter } from './local-storage.adapter';
import { ScannerService } from './scanner.service';
import { Inject } from '@nestjs/common';

export function createStorageAdapter(): StorageAdapter {
  const driver =
    process.env.STORAGE_DRIVER ||
    (process.env.NODE_ENV === 'production' || (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
      ? 'supabase'
      : 'local');
  return driver === 'local' ? new LocalStorageAdapter() : new SupabaseStorageAdapter();
}

/**
 * Serves objects for the LOCAL driver only, through unguessable HMAC-signed, expiring links.
 * With the Supabase driver this route does not exist (404) because Supabase serves its own signed URLs.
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
  providers: [{ provide: STORAGE_ADAPTER, useFactory: createStorageAdapter }, ScannerService],
  exports: [STORAGE_ADAPTER, ScannerService]
})
export class StorageModule {}
