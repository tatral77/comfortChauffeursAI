import { Module } from '@nestjs/common';
import { SiteContentAdminController, SiteContentPublicController } from './site-content.controller';
import { SiteContentService } from './site-content.service';
import { AboutContentService } from './about-content.service';

@Module({
  controllers: [SiteContentPublicController, SiteContentAdminController],
  providers: [SiteContentService, AboutContentService]
})
export class SiteContentModule {}
