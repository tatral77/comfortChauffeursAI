import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { UserProfile } from '@comfort-chauffeurs/contracts';
import { AccountService } from './account.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { CurrentUser, Roles } from './roles.decorator';

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Length(2, 120)
  fullName?: string;

  @IsOptional()
  @Matches(/^([+0-9()\-\s]{6,30})?$/, { message: 'phone must be a valid phone number' })
  phone?: string;
}

class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MaxLength(128)
  newPassword!: string;
}

class DeletionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

class DeletionDecisionDto {
  @IsIn(['complete', 'reject'])
  action!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

const HOUR = 60 * 60 * 1000;

/** The signed-in person's own account. */
@Controller(['me', 'api/v1/me'])
@UseGuards(JwtAuthGuard)
export class AccountController {
  constructor(private readonly svc: AccountService) {}

  @Patch('profile')
  updateProfile(@CurrentUser() user: UserProfile, @Body() dto: UpdateProfileDto) {
    return this.svc.updateProfile(user.id, dto);
  }

  @Post('password')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  changePassword(@CurrentUser() user: UserProfile, @Body() dto: ChangePasswordDto) {
    return this.svc.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }

  @Get('export')
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  exportData(@CurrentUser() user: UserProfile) {
    return this.svc.exportData(user.id);
  }

  @Get('deletion-request')
  myDeletionRequest(@CurrentUser() user: UserProfile) {
    return this.svc.myDeletionRequest(user.id);
  }

  @Post('deletion-request')
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  requestDeletion(@CurrentUser() user: UserProfile, @Body() dto: DeletionDto) {
    return this.svc.requestDeletion(user.id, dto.reason);
  }

  @Delete('deletion-request')
  withdrawDeletion(@CurrentUser() user: UserProfile) {
    return this.svc.withdrawDeletion(user.id);
  }
}

/** Staff handling of account closure requests. */
@Controller(['admin/account-closures', 'api/v1/admin/account-closures'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class AccountClosuresAdminController {
  constructor(private readonly svc: AccountService) {}

  @Get()
  @Roles('admin', 'customer_support')
  list(@Query('status') status?: string) {
    return this.svc.listDeletionRequests(status);
  }

  @Post(':id/decision')
  @Roles('admin')
  decide(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: DeletionDecisionDto, @CurrentUser() user: UserProfile) {
    return this.svc.decideDeletion(user.id, id, dto.action, dto.note);
  }
}
