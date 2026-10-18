import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  UseGuards,
  Request,
  Query
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ResourcesService } from './resources.service';
import {
  CreatePhysicalVehicleDto,
  UpdatePhysicalVehicleDto,
  CreateChauffeurDto,
  CreateResourceBlockDto,
  ReviewLeaveRequestDto
} from './dto/resources.dto';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ResourcesController {
  constructor(private readonly resourcesService: ResourcesService) {}

  // --- VEHICLES ---
  @Get(['admin/resources/vehicles', 'api/v1/admin/resources/vehicles'])
  @Roles('admin', 'operations')
  async listVehicles() {
    return this.resourcesService.listVehicles();
  }

  @Post(['admin/resources/vehicles', 'api/v1/admin/resources/vehicles'])
  @Roles('admin', 'operations')
  async createVehicle(@Body() dto: CreatePhysicalVehicleDto) {
    return this.resourcesService.createVehicle(dto);
  }

  @Get(['admin/resources/vehicles/:id', 'api/v1/admin/resources/vehicles/:id'])
  @Roles('admin', 'operations')
  async getVehicle(@Param('id') id: string) {
    return this.resourcesService.getVehicleById(id);
  }

  @Put(['admin/resources/vehicles/:id', 'api/v1/admin/resources/vehicles/:id'])
  @Roles('admin', 'operations')
  async updateVehicle(@Param('id') id: string, @Body() dto: UpdatePhysicalVehicleDto) {
    return this.resourcesService.updateVehicle(id, dto);
  }

  // --- CHAUFFEURS ---
  @Get(['admin/resources/chauffeurs', 'api/v1/admin/resources/chauffeurs'])
  @Roles('admin', 'operations')
  async listChauffeurs() {
    return this.resourcesService.listChauffeurs();
  }

  @Post(['admin/resources/chauffeurs', 'api/v1/admin/resources/chauffeurs'])
  @Roles('admin', 'operations')
  async createChauffeur(@Body() dto: CreateChauffeurDto) {
    return this.resourcesService.createChauffeur(dto);
  }

  @Get(['admin/resources/chauffeurs/:id', 'api/v1/admin/resources/chauffeurs/:id'])
  @Roles('admin', 'operations')
  async getChauffeur(@Param('id') id: string) {
    return this.resourcesService.getChauffeurById(id);
  }

  // --- LEAVE REQUESTS ---
  @Get(['admin/resources/leave-requests', 'api/v1/admin/resources/leave-requests'])
  @Roles('admin', 'operations')
  async listLeaveRequests() {
    return this.resourcesService.listLeaveRequests();
  }

  @Post(['admin/resources/leave-requests/:id/review', 'api/v1/admin/resources/leave-requests/:id/review'])
  @Roles('admin', 'operations')
  async reviewLeave(
    @Param('id') id: string,
    @Body() dto: ReviewLeaveRequestDto,
    @Request() req: any
  ) {
    return this.resourcesService.reviewLeaveRequest(id, req.user.id, dto);
  }

  // --- RESOURCE BLOCKS ---
  @Get(['admin/resources/blocks', 'api/v1/admin/resources/blocks'])
  @Roles('admin', 'operations')
  async listBlocks(
    @Query('resource_type') resourceType?: string,
    @Query('resource_id') resourceId?: string
  ) {
    return this.resourcesService.listResourceBlocks(resourceType, resourceId);
  }

  @Post(['admin/resources/blocks', 'api/v1/admin/resources/blocks'])
  @Roles('admin', 'operations')
  async createBlock(@Body() dto: CreateResourceBlockDto, @Request() req: any) {
    return this.resourcesService.createResourceBlock(req.user.id, dto);
  }

  // --- DEFECT REPORTS ---
  @Get(['admin/resources/defects', 'api/v1/admin/resources/defects'])
  @Roles('admin', 'operations')
  async listDefects() {
    return this.resourcesService.listDefectReports();
  }

  @Post(['admin/resources/defects/:id/resolve', 'api/v1/admin/resources/defects/:id/resolve'])
  @Roles('admin', 'operations')
  async resolveDefect(
    @Param('id') id: string,
    @Body('action_taken') actionTaken: string,
    @Request() req: any
  ) {
    return this.resourcesService.resolveDefectReport(id, req.user.id, actionTaken || 'Resolved by operations');
  }
}
