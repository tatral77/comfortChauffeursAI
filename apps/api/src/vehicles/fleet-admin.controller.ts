import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
    Post,
  Put,
  Query,
  Request,
  Res,
  UseGuards
} from '@nestjs/common';
import { Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/public.decorator';
import { FleetAdminService } from './fleet-admin.service';
import { ParseIdPipe } from './id.pipe';
import { PhysicalVehicleDto, ReorderImagesDto, UpdateImageDto, VehicleListingDto } from './dto/fleet.dto';

/** Staff-only fleet management: website listings, their image galleries, and the admin-only vehicle records. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class FleetAdminController {
  constructor(private readonly fleet: FleetAdminService) {}

  /* ---- website listings ---- */

  @Get(['admin/fleet/listings', 'api/v1/admin/fleet/listings'])
  @Roles('admin', 'operations')
  list() {
    return this.fleet.listListings();
  }

  @Post(['admin/fleet/listings', 'api/v1/admin/fleet/listings'])
  @Roles('admin', 'operations')
  create(@Body() dto: VehicleListingDto, @Request() req: any) {
    return this.fleet.createListing(req.user.id, req.user.roles || [], dto);
  }

  @Get(['admin/fleet/listings/:id', 'api/v1/admin/fleet/listings/:id'])
  @Roles('admin', 'operations')
  get(@Param('id', new ParseIdPipe()) id: string) {
    return this.fleet.getListing(id);
  }

  @Put(['admin/fleet/listings/:id', 'api/v1/admin/fleet/listings/:id'])
  @Roles('admin', 'operations')
  update(@Param('id', new ParseIdPipe()) id: string, @Body() dto: VehicleListingDto, @Request() req: any) {
    return this.fleet.updateListing(req.user.id, req.user.roles || [], id, dto);
  }

  @Delete(['admin/fleet/listings/:id', 'api/v1/admin/fleet/listings/:id'])
  @Roles('admin')
  remove(@Param('id', new ParseIdPipe()) id: string, @Request() req: any) {
    return this.fleet.deleteListing(req.user.id, req.user.roles || [], id);
  }

  /* ---- gallery ---- */

  /** Raw image bytes (image/jpeg | image/png | image/webp), one per request. */
  @Post(['admin/fleet/listings/:id/images', 'api/v1/admin/fleet/listings/:id/images'])
  @Roles('admin', 'operations')
  addImage(
    @Param('id', new ParseIdPipe()) id: string,
    @Headers('content-type') contentType: string,
    @Query('alt') alt: string | undefined,
    @Body() body: unknown,
    @Request() req: any
  ) {
    return this.fleet.addImage(req.user.id, req.user.roles || [], id, contentType, body, alt);
  }

  @Put(['admin/fleet/listings/:id/images-order', 'api/v1/admin/fleet/listings/:id/images-order'])
  @Roles('admin', 'operations')
  reorder(@Param('id', new ParseIdPipe()) id: string, @Body() dto: ReorderImagesDto) {
    return this.fleet.reorderImages(id, dto.imageIds);
  }

  @Put(['admin/fleet/listings/:id/images/:imageId', 'api/v1/admin/fleet/listings/:id/images/:imageId'])
  @Roles('admin', 'operations')
  updateImage(
    @Param('id', new ParseIdPipe()) id: string,
    @Param('imageId', new ParseIdPipe()) imageId: string,
    @Body() dto: UpdateImageDto
  ) {
    return this.fleet.updateImage(id, imageId, dto.altText);
  }

  @Post(['admin/fleet/listings/:id/images/:imageId/primary', 'api/v1/admin/fleet/listings/:id/images/:imageId/primary'])
  @Roles('admin', 'operations')
  setPrimary(
    @Param('id', new ParseIdPipe()) id: string,
    @Param('imageId', new ParseIdPipe()) imageId: string,
    @Request() req: any
  ) {
    return this.fleet.setPrimary(req.user.id, req.user.roles || [], id, imageId);
  }

  @Delete(['admin/fleet/listings/:id/images/:imageId', 'api/v1/admin/fleet/listings/:id/images/:imageId'])
  @Roles('admin', 'operations')
  removeImage(
    @Param('id', new ParseIdPipe()) id: string,
    @Param('imageId', new ParseIdPipe()) imageId: string,
    @Request() req: any
  ) {
    return this.fleet.removeImage(req.user.id, req.user.roles || [], id, imageId);
  }

  /* ---- fleet vehicles (admin-only data) ---- */

  @Post(['admin/fleet/vehicles', 'api/v1/admin/fleet/vehicles'])
  @Roles('admin', 'operations')
  createVehicle(@Body() dto: PhysicalVehicleDto, @Request() req: any) {
    return this.fleet.createPhysical(req.user.id, req.user.roles || [], dto);
  }

  @Get(['admin/fleet/vehicles/:id', 'api/v1/admin/fleet/vehicles/:id'])
  @Roles('admin', 'operations')
  getVehicle(@Param('id', new ParseIdPipe()) id: string) {
    return this.fleet.getPhysical(id);
  }

  @Put(['admin/fleet/vehicles/:id', 'api/v1/admin/fleet/vehicles/:id'])
  @Roles('admin', 'operations')
  updateVehicle(@Param('id', new ParseIdPipe()) id: string, @Body() dto: PhysicalVehicleDto, @Request() req: any) {
    return this.fleet.updatePhysical(req.user.id, req.user.roles || [], id, dto);
  }
}

/** Public, cacheable access to uploaded gallery images (the storage bucket itself stays private). */
@Controller('api/v1/vehicles/media')
export class VehicleMediaController {
  constructor(private readonly fleet: FleetAdminService) {}

  @Public()
  @SkipThrottle()
  @Get(':imageId')
  async image(@Param('imageId', new ParseIdPipe()) imageId: string, @Res() res: Response) {
    const img = await this.fleet.readUploadedImage(imageId);
    if (!img) throw new NotFoundException();
    res.setHeader('Content-Type', img.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(img.data);
  }
}
