import { Body, Controller, Delete, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { SiteContentService } from './site-content.service';
import { SiteStatDto, TestimonialDto } from './dto/site-content.dto';

/** Public, cacheable reads: only published items are ever returned. */
@Controller('api/v1')
export class SiteContentPublicController {
  constructor(private readonly content: SiteContentService) {}

  @SkipThrottle()
  @Get('testimonials')
  testimonials() {
    return this.content.publicTestimonials();
  }

  @SkipThrottle()
  @Get('site-stats')
  stats() {
    return this.content.publicStats();
  }
}

/** Staff management of reviews and headline figures. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'content_editor', 'operations')
export class SiteContentAdminController {
  constructor(private readonly content: SiteContentService) {}

  @Get(['admin/site/testimonials', 'api/v1/admin/site/testimonials'])
  listTestimonials() {
    return this.content.listTestimonials();
  }

  @Post(['admin/site/testimonials', 'api/v1/admin/site/testimonials'])
  createTestimonial(@Body() dto: TestimonialDto, @Request() req: any) {
    return this.content.createTestimonial(req.user.id, req.user.roles || [], dto);
  }

  @Put(['admin/site/testimonials/:id', 'api/v1/admin/site/testimonials/:id'])
  updateTestimonial(@Param('id') id: string, @Body() dto: TestimonialDto, @Request() req: any) {
    return this.content.updateTestimonial(req.user.id, req.user.roles || [], id, dto);
  }

  @Delete(['admin/site/testimonials/:id', 'api/v1/admin/site/testimonials/:id'])
  deleteTestimonial(@Param('id') id: string, @Request() req: any) {
    return this.content.deleteTestimonial(req.user.id, req.user.roles || [], id);
  }

  @Get(['admin/site/stats', 'api/v1/admin/site/stats'])
  listStats() {
    return this.content.listStats();
  }

  @Post(['admin/site/stats', 'api/v1/admin/site/stats'])
  createStat(@Body() dto: SiteStatDto, @Request() req: any) {
    return this.content.createStat(req.user.id, req.user.roles || [], dto);
  }

  @Put(['admin/site/stats/:id', 'api/v1/admin/site/stats/:id'])
  updateStat(@Param('id') id: string, @Body() dto: SiteStatDto, @Request() req: any) {
    return this.content.updateStat(req.user.id, req.user.roles || [], id, dto);
  }

  @Delete(['admin/site/stats/:id', 'api/v1/admin/site/stats/:id'])
  deleteStat(@Param('id') id: string, @Request() req: any) {
    return this.content.deleteStat(req.user.id, req.user.roles || [], id);
  }
}
