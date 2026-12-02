import { Controller, Get } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Controller('api/v1/health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  async check() {
    let dbStatus = 'ok';
    try {
      await this.db.query('SELECT 1');
    } catch {
      dbStatus = 'degraded';
    }

    return {
      status: 'ok',
      database: dbStatus,
      service: 'comfort-chauffeurs-api',
      emailMode: process.env.EMAIL_TEST_MODE === 'true' ? 'capture' : 'live',
      paymentProvider: process.env.PAYMENTS_DISABLED === 'true' ? 'disabled' : process.env.STRIPE_SECRET_KEY ? (process.env.STRIPE_SECRET_KEY.includes('_test_') ? 'stripe-test' : 'stripe-live') : 'sandbox',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime())
    };
  }
}
