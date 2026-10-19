import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FeatureFlagsService } from './feature-flags.service';
import { FeatureFlagGuard } from './feature-flag.guard';
import { FeatureFlagsController } from './feature-flags.controller';

@Global()
@Module({
  controllers: [FeatureFlagsController],
  providers: [FeatureFlagsService, { provide: APP_GUARD, useClass: FeatureFlagGuard }],
  exports: [FeatureFlagsService]
})
export class FeaturesModule {}
