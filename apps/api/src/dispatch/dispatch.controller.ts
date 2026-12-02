import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Put,
  UseGuards,
  Request
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { DispatchService } from './dispatch.service';
import { AssignJobDto, ReassignJobDto, ReleaseAssignmentDto, CreateHoldDto, DeclineAssignmentDto, SetAvailabilityDto, DispatchSettingsDto } from './dto/dispatch.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Get(['admin/dispatch', 'api/v1/admin/dispatch'])
  @Roles('admin', 'operations')
  async getOverview() {
    return this.dispatchService.getOverview();
  }

  @Post(['admin/assignments', 'api/v1/admin/assignments'])
  @Roles('admin', 'operations')
  async assignJob(@Body() dto: AssignJobDto, @Request() req: any) {
    return this.dispatchService.assignJob(req.user.id, dto, req.user.roles?.includes('admin'));
  }

  @Post(['admin/assignments/:jobId/reassign', 'api/v1/admin/assignments/:jobId/reassign'])
  @Roles('admin', 'operations')
  async reassignJob(
    @Param('jobId') jobId: string,
    @Body() dto: ReassignJobDto,
    @Request() req: any
  ) {
    return this.dispatchService.reassignJob(jobId, req.user.id, dto, req.user.roles?.includes('admin'));
  }

  @Post(['admin/assignments/:jobId/release', 'api/v1/admin/assignments/:jobId/release'])
  @Roles('admin', 'operations')
  async releaseJob(
    @Param('jobId') jobId: string,
    @Body() dto: ReleaseAssignmentDto,
    @Request() req: any
  ) {
    return this.dispatchService.releaseAssignment(jobId, req.user.id, dto);
  }

  @Post(['admin/dispatch/holds', 'api/v1/admin/dispatch/holds'])
  @Roles('admin', 'operations')
  async createHold(@Body() dto: CreateHoldDto) {
    return this.dispatchService.createHold(dto);
  }

  @Post(['admin/dispatch/tasks/:taskId/resolve', 'api/v1/admin/dispatch/tasks/:taskId/resolve'])
  @Roles('admin', 'operations')
  async resolveTask(@Param('taskId') taskId: string) {
    return this.dispatchService.resolveTask(taskId);
  }

  @Post(['admin/dispatch/tasks/resolve-all', 'api/v1/admin/dispatch/tasks/resolve-all'])
  @Roles('admin', 'operations')
  async resolveAllTasks() {
    return this.dispatchService.resolveAllTasks();
  }

  @Get(['admin/dispatch/board', 'api/v1/admin/dispatch/board'])
  @Roles('admin', 'operations')
  async board(@Query() q: Record<string, string>) {
    return this.dispatchService.getBoard(q);
  }

  @Get(['admin/dispatch/jobs/:jobId/eligible', 'api/v1/admin/dispatch/jobs/:jobId/eligible'])
  @Roles('admin', 'operations')
  async eligible(@Param('jobId', ParseIdPipe) jobId: string) {
    return this.dispatchService.getEligibleChauffeurs(jobId);
  }

  @Get(['admin/dispatch/jobs/:jobId/assignments', 'api/v1/admin/dispatch/jobs/:jobId/assignments'])
  @Roles('admin', 'operations')
  async assignmentHistory(@Param('jobId', ParseIdPipe) jobId: string) {
    return this.dispatchService.getAssignmentHistory(jobId);
  }

  @Get(['admin/dispatch/settings', 'api/v1/admin/dispatch/settings'])
  @Roles('admin', 'operations')
  async getSettings() {
    return this.dispatchService.getSettings();
  }

  @Put(['admin/dispatch/settings', 'api/v1/admin/dispatch/settings'])
  @Roles('admin')
  async putSettings(@Body() dto: DispatchSettingsDto, @Request() req: any) {
    return this.dispatchService.updateSettings(dto, req.user.id);
  }

  @Post(['admin/dispatch/acknowledgement-sweep', 'api/v1/admin/dispatch/acknowledgement-sweep'])
  @Roles('admin')
  async sweep() {
    return { returned_to_dispatch: await this.dispatchService.sweepTimedOut() };
  }

  @Put(['admin/resources/chauffeurs/:id/availability', 'api/v1/admin/resources/chauffeurs/:id/availability'])
  @Roles('admin', 'operations')
  async setChauffeurAvailability(@Param('id', ParseIdPipe) id: string, @Body() dto: SetAvailabilityDto, @Request() req: any) {
    return this.dispatchService.setAvailability(id, req.user.id, dto);
  }

  @Put(['chauffeur/availability-status', 'api/v1/chauffeur/availability-status'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async setOwnAvailability(@Body() dto: SetAvailabilityDto, @Request() req: any) {
    const id = await this.dispatchService.chauffeurIdForUser(req.user.id);
    return this.dispatchService.setAvailability(id, req.user.id, dto);
  }

  @Post(['chauffeur/jobs/:id/decline', 'api/v1/chauffeur/jobs/:id/decline'])
  @Roles('company_chauffeur', 'external_chauffeur')
  async decline(@Param('id', ParseIdPipe) id: string, @Body() dto: DeclineAssignmentDto, @Request() req: any) {
    return this.dispatchService.declineAssignment(req.user.id, id, dto.reason);
  }
}
