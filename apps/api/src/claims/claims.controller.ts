import {
  Controller,
  Post,
  Body,
  UseGuards
} from '@nestjs/common';
import { IsString, IsOptional, IsNotEmpty } from 'class-validator';
import { ClaimsService } from './claims.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/roles.decorator';
import { UserProfile } from '@comfort-chauffeurs/contracts';

class RequestClaimBody {
  @IsOptional()
  @IsString()
  publicReference?: string;

  @IsOptional()
  @IsString()
  bookingReference?: string;
}

class VerifyClaimBody {
  @IsOptional()
  @IsString()
  publicReference?: string;

  @IsOptional()
  @IsString()
  bookingReference?: string;

  @IsString()
  @IsNotEmpty()
  token: string;
}

@Controller()
@UseGuards(JwtAuthGuard)
export class ClaimsController {
  constructor(private readonly claimsService: ClaimsService) {}

  @Post(['claims/request-token', 'api/v1/customer/claims/request'])
  async requestToken(
    @Body() body: RequestClaimBody,
    @CurrentUser() user: UserProfile
  ) {
    const ref = body.publicReference || body.bookingReference || '';
    return this.claimsService.requestClaimToken(ref, user);
  }

  @Post(['claims/claim', 'api/v1/customer/claims/verify'])
  async verifyToken(
    @Body() body: VerifyClaimBody,
    @CurrentUser() user: UserProfile
  ) {
    const ref = body.publicReference || body.bookingReference || '';
    return this.claimsService.verifyClaimToken(ref, body.token, user);
  }
}
