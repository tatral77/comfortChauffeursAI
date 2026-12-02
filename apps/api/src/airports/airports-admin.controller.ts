import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { PlacesService } from '../places/places.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { ParseIdPipe } from '../vehicles/id.pipe';
import { AirportsService } from './airports.service';

/** Admin: manage airports, their terminals and meeting or drop-off points. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class AirportsAdminController {
  constructor(private readonly airports: AirportsService, private readonly places: PlacesService) {}

  /** The exact position and address of a Google place, for the map box when adding or editing an airport. */
  @Get(['admin/airport-place', 'api/v1/admin/airport-place'])
  @Roles('admin', 'operations')
  place(@Query('placeId') placeId: string) { return this.places.details(placeId); }

  @Get(['admin/airports', 'api/v1/admin/airports'])
  @Roles('admin', 'operations')
  list() { return this.airports.list(true); }

  @Post(['admin/airports', 'api/v1/admin/airports'])
  @Roles('admin')
  create(@Body() b: any, @Req() req: any) { return this.airports.createAirport(b, req.user); }

  @Put(['admin/airports/:id', 'api/v1/admin/airports/:id'])
  @Roles('admin')
  update(@Param('id', ParseIdPipe) id: string, @Body() b: any, @Req() req: any) { return this.airports.updateAirport(id, b, req.user); }

  @Post(['admin/airports/:id/terminals', 'api/v1/admin/airports/:id/terminals'])
  @Roles('admin')
  addTerminal(@Param('id', ParseIdPipe) id: string, @Body() b: any, @Req() req: any) { return this.airports.createTerminal(id, b, req.user); }

  @Put(['admin/airport-terminals/:id', 'api/v1/admin/airport-terminals/:id'])
  @Roles('admin')
  editTerminal(@Param('id', ParseIdPipe) id: string, @Body() b: any, @Req() req: any) { return this.airports.updateTerminal(id, b, req.user); }

  @Delete(['admin/airport-terminals/:id', 'api/v1/admin/airport-terminals/:id'])
  @Roles('admin')
  removeTerminal(@Param('id', ParseIdPipe) id: string, @Req() req: any) { return this.airports.deleteTerminal(id, req.user); }

  @Post(['admin/airport-terminals/:id/points', 'api/v1/admin/airport-terminals/:id/points'])
  @Roles('admin')
  addPoint(@Param('id', ParseIdPipe) id: string, @Body() b: any, @Req() req: any) { return this.airports.createPoint(id, b, req.user); }

  @Put(['admin/airport-points/:id', 'api/v1/admin/airport-points/:id'])
  @Roles('admin')
  editPoint(@Param('id', ParseIdPipe) id: string, @Body() b: any, @Req() req: any) { return this.airports.updatePoint(id, b, req.user); }

  @Delete(['admin/airport-points/:id', 'api/v1/admin/airport-points/:id'])
  @Roles('admin')
  removePoint(@Param('id', ParseIdPipe) id: string, @Req() req: any) { return this.airports.deletePoint(id, req.user); }
}
