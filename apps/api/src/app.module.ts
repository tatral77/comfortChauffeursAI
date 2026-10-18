import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { EmailOutboxModule } from './outbox/email-outbox.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { BookingsModule } from './bookings/bookings.module';
import { ContactModule } from './contact/contact.module';
import { HealthController } from './health/health.controller';
import { AuthModule } from './auth/auth.module';
import { ClaimsModule } from './claims/claims.module';
import { QuotesModule } from './quotes/quotes.module';
import { RequestsModule } from './requests/requests.module';
import { MessagesModule } from './messages/messages.module';
import { AdminModule } from './admin/admin.module';
import { CmsModule } from './cms/cms.module';
import { ResourcesModule } from './resources/resources.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { ChauffeursModule } from './chauffeurs/chauffeurs.module';
import { ProvidersModule } from './providers/providers.module';
import { ComprehensiveModule } from './comprehensive/comprehensive.module';
import { FinanceModule } from './finance/finance.module';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env']
    }),
    DatabaseModule,
    IdempotencyModule,
    EmailOutboxModule,
    VehiclesModule,
    BookingsModule,
    ContactModule,
    AuthModule,
    ClaimsModule,
    QuotesModule,
    RequestsModule,
    MessagesModule,
    AdminModule,
    CmsModule,
    ResourcesModule,
    DispatchModule,
    ChauffeursModule,
    ProvidersModule,
    ComprehensiveModule,
    FinanceModule,
    NotificationsModule
  ],
  controllers: [HealthController]
})
export class AppModule {}
