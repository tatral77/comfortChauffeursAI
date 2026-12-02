import { Module } from '@nestjs/common';
import { PlacesController } from './places.controller';
import { PricingAdminController } from './pricing-admin.controller';
import { PlacesService } from './places.service';
import { PricingService } from './pricing.service';

@Module({ controllers: [PlacesController, PricingAdminController], providers: [PlacesService, PricingService], exports: [PricingService, PlacesService] })
export class PlacesModule {}
