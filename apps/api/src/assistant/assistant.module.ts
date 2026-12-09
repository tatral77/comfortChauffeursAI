import { Module } from '@nestjs/common';
import { PlacesModule } from '../places/places.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({ imports: [PlacesModule, VehiclesModule], controllers: [AssistantController], providers: [AssistantService] })
export class AssistantModule {}
