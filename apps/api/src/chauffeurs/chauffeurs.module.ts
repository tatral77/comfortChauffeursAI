import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ChauffeursController } from './chauffeurs.controller';
import { ChauffeursService } from './chauffeurs.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ChauffeursController],
  providers: [ChauffeursService],
  exports: [ChauffeursService]
})
export class ChauffeursModule {}
