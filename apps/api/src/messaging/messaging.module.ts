import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { MessagingService } from './messaging.service';

@Global()
@Module({ imports: [DatabaseModule], providers: [MessagingService], exports: [MessagingService] })
export class MessagingModule {}
