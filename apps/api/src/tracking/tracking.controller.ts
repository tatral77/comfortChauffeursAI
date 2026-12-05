import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { IsNumber, IsOptional, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { TrackingService } from './tracking.service';

class PingBody {
  @IsNumber() @Min(-90) @Max(90) lat!: number;
  @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100000) accuracy_m?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(360) heading_deg?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(120) speed_mps?: number;
}

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class TrackingController {
  constructor(private readonly svc: TrackingService) {}

  @Post(['chauffeur/jobs/:id/location', 'api/v1/chauffeur/jobs/:id/location'])
  @Roles('company_chauffeur', 'external_chauffeur')
  report(@Param('id', ParseIdPipe) id: string, @Body() dto: PingBody, @Request() req: any) { return this.svc.report(req.user.id, id, dto); }

  /** The customer who owns the booking, or staff. Anyone else gets "not found". */
  @Get(['tracking/jobs/:id', 'api/v1/tracking/jobs/:id'])
  @Roles('customer', 'admin', 'operations', 'dispatcher', 'customer_support')
  view(@Param('id', ParseIdPipe) id: string, @Request() req: any) { return this.svc.view(req.user, id); }
}
