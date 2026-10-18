import {
  Controller,
  Post,
  Body,
  Headers,
  ValidationPipe,
  UsePipes
} from '@nestjs/common';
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
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createEnquiry(
    @Body() dto: CreateContactDto,
    @Headers('idempotency-key') idempotencyKey?: string
  ): Promise<ContactEnquiryResponseDto> {
    const endpoint = '/api/v1/contact-enquiries';

    // 1. Idempotency Check
    if (idempotencyKey) {
      const cached = await this.idempotencyService.check(idempotencyKey, endpoint, dto);
      if (cached) {
        return cached;
      }
    }

    // 2. Execute
    const response = await this.contactService.createEnquiry(dto);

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
