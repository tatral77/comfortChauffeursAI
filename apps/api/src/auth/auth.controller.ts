import { Controller, Post, Get, Delete, Param, Body, UseGuards, HttpCode } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser } from './roles.decorator';
import { Public } from './public.decorator';
import { AuthResponseDto, UserProfile } from '@comfort-chauffeurs/contracts';
import {
  LoginRequestDto,
  RegisterRequestDto,
  RefreshRequestDto,
  TokenRequestDto,
  EmailRequestDto,
  ResetPasswordRequestDto
} from './dto/auth.dto';

const FIFTEEN_MIN = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  @Post(['auth/register', 'api/v1/auth/register'])
  async register(@Body() dto: RegisterRequestDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: FIFTEEN_MIN } })
  @HttpCode(201)
  @Post(['auth/login', 'api/v1/auth/login'])
  async login(@Body() dto: LoginRequestDto): Promise<AuthResponseDto> {
    return this.authService.login(dto);
  }

  @Get(['me', 'api/v1/me'])
  @UseGuards(JwtAuthGuard)
  async getMe(@CurrentUser() user: UserProfile): Promise<UserProfile> {
    return user;
  }

  /** Exchanges a single-use refresh token for a new access + refresh token pair. */
  @Public()
  @Throttle({ default: { limit: 30, ttl: FIFTEEN_MIN } })
  @Post(['auth/refresh', 'api/v1/auth/refresh'])
  async refresh(@Body() dto: RefreshRequestDto): Promise<AuthResponseDto> {
    return this.authService.refresh(dto.refreshToken);
  }

  /** Revokes all sessions of the caller (access tokens via token_version, plus refresh tokens). */
  @Post(['auth/logout', 'api/v1/auth/logout'])
  @UseGuards(JwtAuthGuard)
  async logout(@CurrentUser() user: UserProfile) {
    return this.authService.logout(user.id);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  @HttpCode(200)
  @Post(['auth/password/forgot', 'api/v1/auth/password/forgot'])
  async forgotPassword(@Body() dto: EmailRequestDto) {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  @HttpCode(200)
  @Post(['auth/magic-link/request', 'api/v1/auth/magic-link/request'])
  async requestMagicLink(@Body() dto: EmailRequestDto) {
    return this.authService.requestMagicLink(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @HttpCode(200)
  @Post(['auth/magic-link/verify', 'api/v1/auth/magic-link/verify'])
  async verifyMagicLink(@Body() dto: TokenRequestDto): Promise<AuthResponseDto> {
    return this.authService.verifyMagicLink(dto.token);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @HttpCode(200)
  @Post(['auth/password/reset', 'api/v1/auth/password/reset'])
  async resetPassword(@Body() dto: ResetPasswordRequestDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @HttpCode(200)
  @Post(['auth/email/verify', 'api/v1/auth/email/verify'])
  async verifyEmail(@Body() dto: TokenRequestDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: HOUR } })
  @HttpCode(200)
  @Post(['auth/email/resend-link', 'api/v1/auth/email/resend-link'])
  async resendConfirmationLink(@Body() dto: EmailRequestDto) {
    return this.authService.resendConfirmationLink(dto.email);
  }

  @Post(['auth/email/resend', 'api/v1/auth/email/resend'])
  @Throttle({ default: { limit: 3, ttl: HOUR } })
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  async resendVerification(@CurrentUser() user: UserProfile) {
    return this.authService.requestEmailVerification(user.id);
  }

  @Post(['auth/devices', 'api/v1/auth/devices'])
  @UseGuards(JwtAuthGuard)
  async registerDevice(
    @CurrentUser() user: UserProfile,
    @Body() dto: { deviceToken: string; platform: string; deviceModel?: string }
  ) {
    return this.authService.registerDevice(user.id, dto);
  }

  @Delete(['auth/devices/:deviceToken', 'api/v1/auth/devices/:deviceToken'])
  @UseGuards(JwtAuthGuard)
  async unregisterDevice(@CurrentUser() user: UserProfile, @Param('deviceToken') deviceToken: string) {
    return this.authService.unregisterDevice(user.id, deviceToken);
  }
}
