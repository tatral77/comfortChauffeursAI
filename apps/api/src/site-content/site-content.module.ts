import { Module } from '@nestjs/common';
import { SiteContentAdminController, SiteContentPublicController } from './site-content.controller';
import { SiteContentService } from './site-content.service';
import { AboutContentService } from './about-content.service';
import { GalleryService } from './gallery.service';

@Module({
  controllers: [SiteContentPublicController, SiteContentAdminController],
  providers: [SiteContentService, AboutContentService, GalleryService]
})
export class SiteContentModule {}
