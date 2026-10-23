import { Controller, Get, Post, Param, Body, UseGuards, Request } from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { ConversationsService } from './conversations.service';

class SendDto {
  @IsString()
  @MaxLength(2000)
  message!: string;
}

/** Access to each conversation is decided in the service from the job itself (customer, assigned chauffeur or staff). */
@Controller(['conversations', 'api/v1/conversations'])
@UseGuards(JwtAuthGuard)
export class ConversationsController {
  constructor(private readonly svc: ConversationsService) {}

  @Get()
  list(@Request() req: any) { return this.svc.list(req.user); }

  @Get('unread')
  unread(@Request() req: any) { return this.svc.unread(req.user); }

  @Get('jobs/:jobId')
  get(@Param('jobId', ParseIdPipe) jobId: string, @Request() req: any) { return this.svc.get(req.user, jobId); }

  @Post('jobs/:jobId')
  send(@Param('jobId', ParseIdPipe) jobId: string, @Body() dto: SendDto, @Request() req: any) { return this.svc.send(req.user, jobId, dto.message); }

  @Post('jobs/:jobId/read')
  read(@Param('jobId', ParseIdPipe) jobId: string, @Request() req: any) { return this.svc.markReadChecked(req.user, jobId); }

  /** Messages between the customer and the office about a booking; shown in the same Chats list as "booking_<id>". */
  @Get('bookings/:bookingId')
  getBooking(@Param('bookingId', ParseIdPipe) bookingId: string, @Request() req: any) { return this.svc.getBooking(req.user, bookingId); }

  @Post('bookings/:bookingId')
  sendBooking(@Param('bookingId', ParseIdPipe) bookingId: string, @Body() dto: SendDto, @Request() req: any) { return this.svc.sendBooking(req.user, bookingId, dto.message); }

  @Post('bookings/:bookingId/read')
  readBooking(@Param('bookingId', ParseIdPipe) bookingId: string, @Request() req: any) { return this.svc.markReadBookingChecked(req.user, bookingId); }
}
