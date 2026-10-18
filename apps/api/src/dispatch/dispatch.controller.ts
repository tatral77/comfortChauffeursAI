import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Request
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { DispatchService } from './dispatch.service';
import { AssignJobDto, ReassignJobDto, ReleaseAssignmentDto, CreateHoldDto } from './dto/dispatch.dto';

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
    return this.dispatchService.assignJob(req.user.id, dto);
  }

  @Post(['admin/assignments/:jobId/reassign', 'api/v1/admin/assignments/:jobId/reassign'])
  @Roles('admin', 'operations')
  async reassignJob(
    @Param('jobId') jobId: string,
    @Body() dto: ReassignJobDto,
    @Request() req: any
  ) {
    return this.dispatchService.reassignJob(jobId, req.user.id, dto);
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
}
