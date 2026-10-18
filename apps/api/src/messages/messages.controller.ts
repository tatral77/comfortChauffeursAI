import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Req
} from '@nestjs/common';
import { IsString, IsNotEmpty, IsOptional, IsIn } from 'class-validator';
import { MessagesService } from './messages.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';

class SendBookingMessageInputDto {
  @IsString()
  @IsNotEmpty()
  message: string;

  @IsOptional()
  @IsIn(['customer', 'internal'])
  visibility?: 'customer' | 'internal';
}

@Controller(['messages', 'api/v1/messages'])
@UseGuards(JwtAuthGuard, RolesGuard)
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get('booking/:bookingId')
  async getMessages(@Param('bookingId') bookingId: string, @Req() req: any) {
    return this.messagesService.getMessages(bookingId, req.user);
  }

  @Post('booking/:bookingId')
  async sendMessage(
    @Param('bookingId') bookingId: string,
    @Body() dto: SendBookingMessageInputDto,
    @Req() req: any
  ) {
    return this.messagesService.sendMessage(bookingId, dto, req.user);
  }
}
