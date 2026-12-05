import { Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { PayoutsService } from './payouts.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get(['supplier/payouts/status', 'api/v1/supplier/payouts/status'])
  myStatus(@Request() req: any) { return this.payouts.myStatus(req.user.id); }

  @Post(['supplier/payouts/onboarding', 'api/v1/supplier/payouts/onboarding'])
  onboarding(@Request() req: any) { return this.payouts.onboarding(req.user.id); }

  @Post(['supplier/payouts/dashboard', 'api/v1/supplier/payouts/dashboard'])
  dashboard(@Request() req: any) { return this.payouts.dashboard(req.user.id); }

  @Get(['admin/finance/suppliers/:id/payout-status', 'api/v1/admin/finance/suppliers/:id/payout-status'])
  @Roles('admin', 'finance')
  status(@Param('id', ParseIdPipe) id: string) { return this.payouts.status(id); }

  @Post(['admin/finance/settlements/:id/pay', 'api/v1/admin/finance/settlements/:id/pay'])
  @Roles('admin', 'finance')
  pay(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.payouts.payOut(id, req.user.id); }
}
