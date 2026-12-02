import {
  Controller,
  Get,
  Post,
  Body,
  Headers,
  BadRequestException,
  ValidationPipe,
  UsePipes
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ContactService } from './contact.service';
import { CaptchaService } from './captcha.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { ContactEnquiryResponseDto } from '@comfort-chauffeurs/contracts';
import { IdempotencyService } from '../common/idempotency/idempotency.service';

@Controller('api/v1/contact-enquiries')
export class ContactController {
  constructor(
    private readonly contactService: ContactService,
    private readonly captcha: CaptchaService,
    private readonly idempotencyService: IdempotencyService
  ) {}

  /** A fresh image challenge. Cheap to call, so it has its own, looser limit. */
  @Get('captcha')
  @Throttle({ default: { limit: 40, ttl: 600000 } })
  getCaptcha() {
    return this.captcha.issue();
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 600000 } })
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createEnquiry(
    @Body() dto: CreateContactDto,
    @Headers('idempotency-key') idempotencyKey?: string
  ): Promise<ContactEnquiryResponseDto> {
    const endpoint = '/api/v1/contact-enquiries';

    // Atomic: the key is claimed before the work starts, so duplicates cannot both execute.
    const response = await this.idempotencyService.run(idempotencyKey, endpoint, dto, async () => {
        // Checked inside the idempotent operation, so a retry of an already accepted request is replayed rather than re-checked
        // against a token that has been spent. Bots that fill the hidden field are answered as if it worked (see ContactService).
        const isBot = !!dto.honeypot && dto.honeypot.trim().length > 0;
        if (this.captcha.required && !isBot && !this.captcha.verify(dto.captchaToken, dto.captchaAnswer)) {
          throw new BadRequestException('The security characters were not correct. Please try the new ones shown.');
        }
        return this.contactService.createEnquiry(dto);
    });

    return response;
  }
}
