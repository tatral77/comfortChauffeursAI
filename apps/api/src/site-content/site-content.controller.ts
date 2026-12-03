import { Body, Controller, Delete, Get, Headers, NotFoundException, Param, Post, Put, Query, Request, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { SiteContentService } from './site-content.service';
import { GalleryItemDto, SiteStatDto, SiteValueDto, TeamMemberDto, TestimonialDto } from './dto/site-content.dto';
import { AboutContentService } from './about-content.service';
import { GalleryService } from './gallery.service';

/** Public, cacheable reads: only published items are ever returned. */
@Controller('api/v1')
export class SiteContentPublicController {
  constructor(
    private readonly content: SiteContentService,
    private readonly about: AboutContentService,
    private readonly gallery: GalleryService
  ) {}

  /** The published gallery photos, in the order set in Admin > Gallery. */
  @SkipThrottle()
  @Get('gallery')
  galleryList() {
    return this.gallery.publicList();
  }

  /** An uploaded gallery photo (the storage bucket itself stays private). */
  @SkipThrottle()
  @Get('gallery/:id/image')
  async galleryImage(@Param('id') id: string, @Res() res: Response) {
    const img = await this.gallery.readPublicImage(id);
    if (!img) throw new NotFoundException();
    res.setHeader('Content-Type', img.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(img.data);
  }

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

  @SkipThrottle()
  @Get('team')
  team() {
    return this.about.publicTeam();
  }

  @SkipThrottle()
  @Get('site-values')
  values() {
    return this.about.publicValues();
  }

  /** Photo of a published team member (the storage bucket itself stays private). */
  @SkipThrottle()
  @Get('team/:id/photo')
  async photo(@Param('id') id: string, @Res() res: Response) {
    const img = await this.about.readPublicPhoto(id);
    if (!img) throw new NotFoundException();
    res.setHeader('Content-Type', img.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(img.data);
  }
}

/** Staff management of reviews and headline figures. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'content_editor', 'operations')
export class SiteContentAdminController {
  constructor(
    private readonly content: SiteContentService,
    private readonly about: AboutContentService,
    private readonly gallery: GalleryService
  ) {}

  /* ---- gallery ---- */

  @Get(['admin/site/gallery', 'api/v1/admin/site/gallery'])
  listGallery() {
    return this.gallery.adminList();
  }

  /** Raw image bytes (image/jpeg | image/png | image/webp); the details travel in the query string. */
  @Post(['admin/site/gallery', 'api/v1/admin/site/gallery'])
  addGalleryPhoto(
    @Query('category') category: string,
    @Query('title') title: string,
    @Query('alt') alt: string,
    @Headers('content-type') contentType: string,
    @Body() body: unknown,
    @Request() req: any
  ) {
    return this.gallery.create(req.user.id, req.user.roles || [], { category, title, alt }, contentType, body);
  }

  @Put(['admin/site/gallery/:id', 'api/v1/admin/site/gallery/:id'])
  updateGalleryPhoto(@Param('id') id: string, @Body() dto: GalleryItemDto, @Request() req: any) {
    return this.gallery.update(req.user.id, req.user.roles || [], id, dto);
  }

  @Post(['admin/site/gallery/:id/move', 'api/v1/admin/site/gallery/:id/move'])
  moveGalleryPhoto(@Param('id') id: string, @Body() body: { direction?: string }, @Request() req: any) {
    return this.gallery.move(req.user.id, req.user.roles || [], id, String(body?.direction || ''));
  }

  @Delete(['admin/site/gallery/:id', 'api/v1/admin/site/gallery/:id'])
  deleteGalleryPhoto(@Param('id') id: string, @Request() req: any) {
    return this.gallery.remove(req.user.id, req.user.roles || [], id);
  }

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

  /* ---- team ---- */

  @Get(['admin/site/team', 'api/v1/admin/site/team'])
  listTeam() {
    return this.about.listTeam();
  }

  @Post(['admin/site/team', 'api/v1/admin/site/team'])
  createMember(@Body() dto: TeamMemberDto, @Request() req: any) {
    return this.about.createMember(req.user.id, req.user.roles || [], dto);
  }

  @Put(['admin/site/team/:id', 'api/v1/admin/site/team/:id'])
  updateMember(@Param('id') id: string, @Body() dto: TeamMemberDto, @Request() req: any) {
    return this.about.updateMember(req.user.id, req.user.roles || [], id, dto);
  }

  @Delete(['admin/site/team/:id', 'api/v1/admin/site/team/:id'])
  deleteMember(@Param('id') id: string, @Request() req: any) {
    return this.about.deleteMember(req.user.id, req.user.roles || [], id);
  }

  /** Raw image bytes (image/jpeg | image/png | image/webp). */
  @Post(['admin/site/team/:id/photo', 'api/v1/admin/site/team/:id/photo'])
  setPhoto(@Param('id') id: string, @Headers('content-type') contentType: string, @Body() body: unknown, @Request() req: any) {
    return this.about.setPhoto(req.user.id, req.user.roles || [], id, contentType, body);
  }

  @Delete(['admin/site/team/:id/photo', 'api/v1/admin/site/team/:id/photo'])
  removePhoto(@Param('id') id: string, @Request() req: any) {
    return this.about.removePhoto(req.user.id, req.user.roles || [], id);
  }

  /* ---- values ---- */

  @Get(['admin/site/values', 'api/v1/admin/site/values'])
  listValues() {
    return this.about.listValues();
  }

  @Post(['admin/site/values', 'api/v1/admin/site/values'])
  createValue(@Body() dto: SiteValueDto, @Request() req: any) {
    return this.about.createValue(req.user.id, req.user.roles || [], dto);
  }

  @Put(['admin/site/values/:id', 'api/v1/admin/site/values/:id'])
  updateValue(@Param('id') id: string, @Body() dto: SiteValueDto, @Request() req: any) {
    return this.about.updateValue(req.user.id, req.user.roles || [], id, dto);
  }

  @Delete(['admin/site/values/:id', 'api/v1/admin/site/values/:id'])
  deleteValue(@Param('id') id: string, @Request() req: any) {
    return this.about.deleteValue(req.user.id, req.user.roles || [], id);
  }
}
