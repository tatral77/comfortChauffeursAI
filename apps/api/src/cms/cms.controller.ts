import {
  Controller,
  Get,
  Put,
  Param,
  Body,
  UseGuards,
  Req
} from '@nestjs/common';
import { IsString, IsNotEmpty, IsIn } from 'class-validator';
import { CmsService } from './cms.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

class UpdateCmsPageInputDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  content: string;

  @IsString()
  @IsIn(['draft', 'published'])
  status: 'draft' | 'published';
}

@Controller('cms')
export class CmsController {
  constructor(private readonly cmsService: CmsService) {}

  @Get('admin/pages')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_editor')
  async getAllPages() {
    return this.cmsService.getAllPages();
  }

  @Put('admin/pages/:slug')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'content_editor')
  async upsertPage(
    @Param('slug') slug: string,
    @Body() dto: UpdateCmsPageInputDto,
    @Req() req: any
  ) {
    return this.cmsService.upsertPage(slug, dto, req.user);
  }

  @Get(':slug')
  async getPublishedPage(@Param('slug') slug: string) {
    return this.cmsService.getPublishedPage(slug);
  }
}
