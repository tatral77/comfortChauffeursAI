import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import * as dotenv from 'dotenv';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { validateEnv, getAllowedOrigins } from './config/env.validation';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  // Load env files before validating (first file wins; real environment variables win over both).
  // ENV_FILE selects an explicit file (used by the local test setup, e.g. ENV_FILE=.env.test) so test
  // settings can never silently override the normal .env when the API is started the usual way.
  if (process.env.ENV_FILE) dotenv.config({ path: process.env.ENV_FILE });
  dotenv.config({ path: '.env.local' });
  dotenv.config({ path: '.env' });
  validateEnv();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  if (process.env.TRUST_PROXY) {
    app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);
  }
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      // The API only returns JSON, so lock everything down.
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: { maxAge: 31536000, includeSubDomains: true }
    })
  );

  // Nest parsers keep req.rawBody, required for payment webhook signature verification.
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
  // Compliance document uploads arrive as raw bytes (PDF/JPEG/PNG), capped at 10 MB.
  app.useBodyParser('raw', { type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], limit: '10mb' });

  // Request logging: path only, because query strings may contain one-time tokens.
  app.use((req: any, res: any, next: any) => {
    const start = Date.now();
    res.on('finish', () => {
      logger.log(`[${req.requestId}] ${req.method} ${req.path} ${res.statusCode} (${Date.now() - start}ms)`);
    });
    next();
  });

  const allowedOrigins = getAllowedOrigins();
  app.enableCors({
    origin: (origin, cb) => {
      // No Origin header means a non-browser client (mobile app, curl, server-to-server): CORS does not apply.
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id', 'Accept'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600
  });

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    })
  );

  const port = process.env.PORT || 4000;
  await app.listen(port, '0.0.0.0');
  logger.log(`Comfort Chauffeurs API is listening on port ${port}`);
}

bootstrap();
