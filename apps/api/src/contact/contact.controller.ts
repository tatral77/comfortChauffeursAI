import {
  Controller,
  Post,
  Body,
  Headers,
  ValidationPipe,
  UsePipes
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ContactService } from './contact.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { ContactEnquiryResponseDto } from '@comfort-chauffeurs/contracts';
import { IdempotencyService } from '../common/idempotency/idempotency.service';

@Controller('api/v1/contact-enquiries')
export class ContactController {
  constructor(
    private readonly contactService: ContactService,
    private readonly idempotencyService: IdempotencyService
  ) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 600000 } })
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createEnquiry(
    @Body() dto: CreateContactDto,
    @Headers('idempotency-key') idempotencyKey?: string
  ): Promise<ContactEnquiryResponseDto> {
    const endpoint = '/api/v1/contact-enquiries';

    // Atomic: the key is claimed before the work starts, so duplicates cannot both execute.
    const response = await this.idempotencyService.run(idempotencyKey, endpoint, dto, () =>
      this.contactService.createEnquiry(dto)
    );

    return response;
  }
}
