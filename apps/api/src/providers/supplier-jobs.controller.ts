import { Body, Controller, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { SupplierJobsService } from './supplier-jobs.service';

class StartDrivingDto {
  @IsUUID() vehicleId!: string;
}
class HandBackDto {
  @IsString() @IsNotEmpty() @MaxLength(500) reason!: string;
}

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class SupplierJobsController {
  constructor(private readonly jobs: SupplierJobsService) {}

  /** A freelance chauffeur names the approved vehicle they will drive; they then run the job from the chauffeur screens. */
  @Roles('external_chauffeur')
  @Post(['external-chauffeur/jobs/:id/start-driving', 'api/v1/external-chauffeur/jobs/:id/start-driving'])
  startDriving(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: StartDrivingDto, @Request() req: any) {
    return this.jobs.startDriving(req.user.id, id, dto.vehicleId);
  }

  /** Hand an awarded job back before it starts (freelance chauffeur, or a company's coordinator). */
  @Roles('external_chauffeur', 'partner_company_coordinator')
  @Post([
    'external-chauffeur/jobs/:id/hand-back',
    'api/v1/external-chauffeur/jobs/:id/hand-back',
    'partner-company/jobs/:id/hand-back',
    'api/v1/partner-company/jobs/:id/hand-back'
  ])
  handBack(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: HandBackDto, @Request() req: any) {
    return this.jobs.handBack(req.user.id, id, dto.reason);
  }
}
