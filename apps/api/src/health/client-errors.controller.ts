import { Body, Controller, HttpCode, Logger, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

/**
 * Browser errors reported by the website (see apps/web/src/lib/analytics.ts), written to the server log so they can be searched
 * there. Only short text is kept; nothing is stored in the database, and nothing is trusted: the values are cut and cleaned.
 */
@Controller('api/v1/telemetry')
export class ClientErrorsController {
  private readonly logger = new Logger('ClientError');

  @Post('client-errors')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  report(@Body() b: any) {
    const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, max);
    const kind = clean(b?.kind, 20) || 'error';
    const page = clean(b?.page, 120).split('?')[0];
    this.logger.warn(`${kind} on ${page}: ${clean(b?.message, 300)} | ${clean(b?.stack, 500)}`);
  }
}
