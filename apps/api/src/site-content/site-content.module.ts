import { Module } from '@nestjs/common';
import { SiteContentAdminController, SiteContentPublicController } from './site-content.controller';
import { SiteContentService } from './site-content.service';

@Module({
  controllers: [SiteContentPublicController, SiteContentAdminController],
  providers: [SiteContentService]
})
export class SiteContentModule {}
