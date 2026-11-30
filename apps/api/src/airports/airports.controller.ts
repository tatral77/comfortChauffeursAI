import { Controller, Get, Param } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AirportsService } from './airports.service';
import { ParseIdPipe } from '../vehicles/id.pipe';

/** Public by design: the booking forms list airports, terminals and meeting points for guests too. */
@Controller('api/v1/airports')
export class AirportsController {
  constructor(private readonly airports: AirportsService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  list() {
    return this.airports.list(false);
  }

  @Get('points/:id')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  point(@Param('id', ParseIdPipe) id: string) {
    return this.airports.point(id);
  }
}
