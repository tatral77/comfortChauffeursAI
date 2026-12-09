import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { IdempotencyModule } from './common/idempotency/idempotency.module';
import { EmailOutboxModule } from './outbox/email-outbox.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { PlacesModule } from './places/places.module';
import { TripsModule } from './trips/trips.module';
import { AirportsModule } from './airports/airports.module';
import { BookingsModule } from './bookings/bookings.module';
import { ContactModule } from './contact/contact.module';
import { HealthController } from './health/health.controller';
import { ClientErrorsController } from './health/client-errors.controller';
import { AuthModule } from './auth/auth.module';
import { ClaimsModule } from './claims/claims.module';
import { QuotesModule } from './quotes/quotes.module';
import { RequestsModule } from './requests/requests.module';
import { MessagesModule } from './messages/messages.module';
import { TrackingModule } from './tracking/tracking.module';
import { AdminModule } from './admin/admin.module';
import { CmsModule } from './cms/cms.module';
import { ResourcesModule } from './resources/resources.module';
import { DispatchModule } from './dispatch/dispatch.module';
import { OpportunitiesModule } from './opportunities/opportunities.module';
import { RideModule } from './ride/ride.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ReportsModule } from './reports/reports.module';
import { FeaturesModule } from './features/features.module';
import { LedgerModule } from './ledger/ledger.module';
import { PayoutsModule } from './payouts/payouts.module';
import { StaffBookingsModule } from './staff-bookings/staff-bookings.module';
import { ChauffeursModule } from './chauffeurs/chauffeurs.module';
import { ProvidersModule } from './providers/providers.module';
import { ComprehensiveModule } from './comprehensive/comprehensive.module';
import { FinanceModule } from './finance/finance.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MessagingModule } from './messaging/messaging.module';
import { AssistantModule } from './assistant/assistant.module';
import { StorageModule } from './storage/storage.module';
import { SiteContentModule } from './site-content/site-content.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [process.env.ENV_FILE, '.env.local', '.env'].filter(Boolean) as string[]
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60000, limit: 120 }],
      // Local/CI acceptance suites hammer one IP; never allowed in production (see env validation).
      skipIf: () => process.env.THROTTLE_DISABLED === 'true'
    }),
    DatabaseModule,
    StorageModule,
    IdempotencyModule,
    EmailOutboxModule,
    VehiclesModule,
    PlacesModule,
    TripsModule,
    AirportsModule,
    BookingsModule,
    ContactModule,
    AuthModule,
    ClaimsModule,
    QuotesModule,
    RequestsModule,
    MessagesModule,
    TrackingModule,
    AdminModule,
    CmsModule,
    ResourcesModule,
    DispatchModule,
    OpportunitiesModule,
    RideModule,
    ReviewsModule,
    ReportsModule,
    FeaturesModule,
    LedgerModule,
    PayoutsModule,
    StaffBookingsModule,
    ChauffeursModule,
    ProvidersModule,
    ComprehensiveModule,
    FinanceModule,
    NotificationsModule,
    MessagingModule,
    AssistantModule,
    SiteContentModule
  ],
  controllers: [HealthController, ClientErrorsController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }]
})
export class AppModule {}
