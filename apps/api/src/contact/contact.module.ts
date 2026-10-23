import { Module } from '@nestjs/common';
import { ContactController } from './contact.controller';
import { ContactService } from './contact.service';
import { CaptchaService } from './captcha.service';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';

@Module({
  imports: [IdempotencyModule],
  controllers: [ContactController],
  providers: [ContactService, CaptchaService],
  exports: [ContactService]
})
export class ContactModule {}
