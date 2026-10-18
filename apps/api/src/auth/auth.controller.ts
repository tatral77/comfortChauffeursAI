import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Headers,
  Body,
  UseGuards,
  ValidationPipe,
  UsePipes,
  UnauthorizedException
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser } from './roles.decorator';
import {
  LoginDto,
  RegisterDto,
  AuthResponseDto,
  UserProfile
} from '@comfort-chauffeurs/contracts';

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post(['auth/register', 'api/v1/auth/register'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  async register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  @Post(['auth/login', 'api/v1/auth/login'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
  async login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(dto);
  }

  @Get(['me', 'api/v1/me'])
  @UseGuards(JwtAuthGuard)
  async getMe(@CurrentUser() user: UserProfile): Promise<UserProfile> {
    return user;
  }

  @Post(['auth/refresh', 'api/v1/auth/refresh'])
  async refresh(@Body() body: { token?: string }, @Headers('authorization') authHeader?: string): Promise<AuthResponseDto> {
    let token = body?.token;
    if (!token && authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    }
    if (!token) {
      throw new UnauthorizedException('Token required for refresh.');
    }
    return this.authService.refresh(token);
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
  async unregisterDevice(
    @CurrentUser() user: UserProfile,
    @Param('deviceToken') deviceToken: string
  ) {
    return this.authService.unregisterDevice(user.id, deviceToken);
  }
}
