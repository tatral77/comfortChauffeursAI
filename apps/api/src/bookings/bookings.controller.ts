import {
  Controller,
  Post,
  Body,
  Headers,
  ValidationPipe,
  UsePipes,
  UseGuards
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { BookingResponseDto } from '@comfort-chauffeurs/contracts';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalAuth } from '../auth/public.decorator';
import { CurrentUser } from '../auth/roles.decorator';

@Controller('api/v1/booking-requests')
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly idempotencyService: IdempotencyService
  ) {}

  @Post()
  @OptionalAuth()
  @Throttle({ default: { limit: 10, ttl: 10 * 60 * 1000 } })
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createBooking(
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    @CurrentUser() user?: { id: string }
  ): Promise<BookingResponseDto> {
    const endpoint = '/api/v1/booking-requests';

    // Identity comes from the verified token (JwtAuthGuard), never from a self-decoded header.
    const customerUserId: string | undefined = user?.id;

    // Atomic: the key is claimed before the work starts, so duplicates cannot both execute.
    const response = await this.idempotencyService.run(idempotencyKey, endpoint, dto, () =>
      this.bookingsService.createBooking(dto, customerUserId)
    );

    return response;
  }
}
