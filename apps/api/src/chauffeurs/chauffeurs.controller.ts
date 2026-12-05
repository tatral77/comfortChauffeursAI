import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  Request
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ChauffeursService } from './chauffeurs.service';
import {
  JobActionDto,
  VehicleCheckDto,
  DefectReportDto,
  ExpenseDto,
  CreateLeaveRequestDto
} from './dto/chauffeur-action.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ChauffeursController {
  constructor(private readonly chauffeursService: ChauffeursService) {}

  @Get(['chauffeur/jobs', 'api/v1/chauffeur/jobs'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async getMyJobs(@Request() req: any) {
    return this.chauffeursService.getMyJobs(req.user.id);
  }

  @Get(['chauffeur/jobs/:id', 'api/v1/chauffeur/jobs/:id'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async getJobById(@Param('id') id: string, @Request() req: any) {
    return this.chauffeursService.getJobById(req.user.id, id);
  }

  @Post(['chauffeur/jobs/:id/actions/:action', 'api/v1/chauffeur/jobs/:id/actions/:action'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async progressJob(
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() dto: JobActionDto,
    @Request() req: any
  ) {
    return this.chauffeursService.progressJob(req.user.id, id, action, dto);
  }

  @Post(['chauffeur/vehicle-checks', 'api/v1/chauffeur/vehicle-checks'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async submitVehicleCheck(@Body() dto: VehicleCheckDto, @Request() req: any) {
    return this.chauffeursService.submitVehicleCheck(req.user.id, dto);
  }

  @Post(['chauffeur/defects', 'api/v1/chauffeur/defects'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async submitDefect(@Body() dto: DefectReportDto, @Request() req: any) {
    return this.chauffeursService.submitDefectReport(req.user.id, dto);
  }

  @Post(['chauffeur/expenses', 'api/v1/chauffeur/expenses'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async submitExpense(@Body() dto: ExpenseDto, @Request() req: any) {
    return this.chauffeursService.submitExpense(req.user.id, dto);
  }

  @Get(['chauffeur/availability', 'api/v1/chauffeur/availability'])
  @Roles('company_chauffeur')
  async getAvailability(@Request() req: any) {
    return this.chauffeursService.getMyAvailability(req.user.id);
  }

  @Post(['chauffeur/leave-requests', 'api/v1/chauffeur/leave-requests'])
  @Roles('company_chauffeur')
  async requestLeave(@Body() dto: CreateLeaveRequestDto, @Request() req: any) {
    return this.chauffeursService.requestLeave(req.user.id, dto);
  }

  @Get(['chauffeur/profile', 'api/v1/chauffeur/profile'])
  @Roles('company_chauffeur')
  async getProfile(@Request() req: any) {
    return this.chauffeursService.getProfile(req.user.id);
  }

  @Post(['chauffeur/jobs/:id/expenses-confirmation', 'api/v1/chauffeur/jobs/:id/expenses-confirmation'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async confirmExpenses(@Param('id') id: string, @Body() body: { no_expenses?: boolean }, @Request() req: any) {
    return this.chauffeursService.confirmExpenses(req.user.id, id, !!body?.no_expenses);
  }

  @Get(['chauffeur/expenses', 'api/v1/chauffeur/expenses'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async myExpenses(@Request() req: any) {
    return this.chauffeursService.getMyExpenses(req.user.id);
  }

  @Get(['admin/expenses', 'api/v1/admin/expenses'])
  @Roles('admin', 'operations', 'finance')
  async listExpenses(@Query('status') status?: string) {
    return this.chauffeursService.listExpenses(status);
  }

  @Post(['admin/expenses/:id/decision', 'api/v1/admin/expenses/:id/decision'])
  @Roles('admin', 'operations', 'finance')
  async decideExpense(@Param('id') id: string, @Body() body: { decision: string; note?: string; reference?: string }, @Request() req: any) {
    return this.chauffeursService.decideExpense(req.user.id, id, body || ({} as any));
  }

  @Get(['chauffeur/vehicles', 'api/v1/chauffeur/vehicles'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async getVehicles(@Request() req: any) {
    return this.chauffeursService.getVehicles(req.user.id);
  }
}

