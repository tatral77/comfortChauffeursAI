import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  Param,
  UseGuards,
  Req
} from '@nestjs/common';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsNumber
} from 'class-validator';
import { RequestsService } from './requests.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

class CreateChangeRequestInputDto {
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @IsString()
  @IsNotEmpty()
  requestType: any;

  @IsString()
  @IsNotEmpty()
  details: string;
}

class CreateCancellationRequestInputDto {
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @IsString()
  @IsNotEmpty()
  reason: string;
}

class ReviewChangeInputDto {
  @IsBoolean()
  approve: boolean;

  @IsOptional()
  @IsString()
  staffNotes?: string;
}

class ReviewCancellationInputDto {
  @IsBoolean()
  approve: boolean;

  @IsOptional()
  @IsNumber()
  cancellationFeePence?: number;

  @IsOptional()
  @IsString()
  staffNotes?: string;
}

@Controller(['requests', 'api/v1/requests'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Post('change')
  async createChange(@Body() dto: CreateChangeRequestInputDto, @Req() req: any) {
    return this.requestsService.createChangeRequest(dto as any, req.user);
  }

  @Post('cancellation')
  async createCancellation(@Body() dto: CreateCancellationRequestInputDto, @Req() req: any) {
    return this.requestsService.createCancellationRequest(dto as any, req.user);
  }

  @Get('booking/:bookingId')
  async getForBooking(@Param('bookingId') bookingId: string, @Req() req: any) {
    return this.requestsService.getChangeRequestsForBooking(bookingId, req.user);
  }

  @Patch('change/:id/review')
  @Roles('admin', 'operations')
  async reviewChange(
    @Param('id') id: string,
    @Body() body: ReviewChangeInputDto,
    @Req() req: any
  ) {
    return this.requestsService.reviewChangeRequest(id, body.approve, body.staffNotes || '', req.user);
  }

  @Patch('cancellation/:id/review')
  @Roles('admin', 'operations')
  async reviewCancellation(
    @Param('id') id: string,
    @Body() body: ReviewCancellationInputDto,
    @Req() req: any
  ) {
    return this.requestsService.reviewCancellationRequest(
      id,
      body.approve,
      body.cancellationFeePence || 0,
      body.staffNotes || '',
      req.user
    );
  }
}
