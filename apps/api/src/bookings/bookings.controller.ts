import {
  Controller,
  Post,
  Body,
  Headers,
  ValidationPipe,
  UsePipes
} from '@nestjs/common';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { BookingResponseDto } from '@comfort-chauffeurs/contracts';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import { verifyJwt } from '../auth/jwt.util';

@Controller('api/v1/booking-requests')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly idempotencyService: IdempotencyService
  ) {}

  @Post()
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createBooking(
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('authorization') authHeader?: string
  ): Promise<BookingResponseDto> {
    const endpoint = '/api/v1/booking-requests';

    // 1. Check idempotency replay
    if (idempotencyKey) {
      const cached = await this.idempotencyService.check(idempotencyKey, endpoint, dto);
      if (cached) {
        return cached;
      }
    }

    // Check optional authenticated user
    let customerUserId: string | undefined;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const decoded = verifyJwt(token);
      if (decoded && decoded.sub) {
        customerUserId = decoded.sub;
      }
    }

    // 2. Execute booking creation
    const response = await this.bookingsService.createBooking(dto, customerUserId);

    // 3. Store idempotency record
    if (idempotencyKey) {
      await this.idempotencyService.store(
        idempotencyKey,
        endpoint,
        dto,
        response.reference,
        response
      );
    }

    return response;
  }
}
