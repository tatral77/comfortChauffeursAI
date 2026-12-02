import {
  Controller,
  Get,
  Patch,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  Req
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean } from 'class-validator';
import { NotificationsService } from './notifications.service';
import { ComplianceAlertsService } from './compliance-alerts.service';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

class PreferencesDto {
  @IsBoolean()
  pushEnabled!: boolean;
}

@Controller(['notifications', 'api/v1/notifications'])
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly compliance: ComplianceAlertsService
  ) {}

  @Get()
  async getNotifications(@Req() req: any, @Query('limit') limit?: string) {
    const lim = limit ? parseInt(limit, 10) : 50;
    return this.notificationsService.getUserNotifications(req.user.id, lim);
  }

  @Patch(':id/read')
  async markAsRead(@Req() req: any, @Param('id') id: string) {
    return this.notificationsService.markAsRead(req.user.id, id);
  }

  @Get('preferences')
  async getPreferences(@Req() req: any) {
    return this.notificationsService.getPreferences(req.user.id);
  }

  @Put('preferences')
  async setPreferences(@Req() req: any, @Body() dto: PreferencesDto) {
    return this.notificationsService.setPreferences(req.user.id, dto.pushEnabled);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('test')
  async sendTest(@Req() req: any) {
    return this.notificationsService.sendTest(req.user.id);
  }

  /** Staff: look for expiring vehicle and chauffeur documents now and notify the operations team. */
  @UseGuards(RolesGuard)
  @Roles('admin', 'operations')
  @Post('compliance-check')
  async complianceCheck() {
    return { sent: await this.compliance.runOnce() };
  }

  @Post('mark-all-read')
  async markAllAsRead(@Req() req: any) {
    return this.notificationsService.markAllAsRead(req.user.id);
  }
}
