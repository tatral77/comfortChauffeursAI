import { Controller, Get, Put, Param, Body, UseGuards, Request, NotFoundException, BadRequestException } from '@nestjs/common';
import { IsBoolean, IsString, MinLength, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { FeatureFlagsService } from './feature-flags.service';

class SetFlagDto {
  @IsBoolean() enabled!: boolean;
  @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

@Controller(['admin/feature-flags', 'api/v1/admin/feature-flags'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class FeatureFlagsController {
  constructor(private readonly flags: FeatureFlagsService) {}

  @Get()
  @Roles('admin', 'operations')
  async list() { return { enforced: this.flags.enforced, flags: await this.flags.list() }; }

  @Put(':key')
  @Roles('admin')
  async set(@Param('key') key: string, @Body() dto: SetFlagDto, @Request() req: any) {
    if (!/^[a-z0-9_.]{3,80}$/.test(key)) throw new BadRequestException('Invalid flag name.');
    const r = await this.flags.set(req.user.id, key, dto.enabled, dto.reason.trim());
    if (!r) throw new NotFoundException('Unknown flag.');
    return r;
  }
}
