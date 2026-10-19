import { Global, Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { ComplianceAlertsService } from './compliance-alerts.service';
import { NotificationsController } from './notifications.controller';
import { DatabaseModule } from '../database/database.module';

@Global()
@Module({
  imports: [DatabaseModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, PushService, ComplianceAlertsService],
  exports: [NotificationsService, PushService]
})
export class NotificationsModule {}
