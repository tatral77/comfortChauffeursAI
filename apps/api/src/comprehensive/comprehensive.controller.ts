import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Request,
  ValidationPipe,
  UsePipes,
  UseGuards,
  UnauthorizedException,
  ForbiddenException
} from '@nestjs/common';
import { ComprehensiveService } from './comprehensive.service';
import {
  CreateComprehensiveBookingDto,
  SaveComprehensiveDraftDto,
  CreateItineraryQuoteDto,
  AcceptItineraryRevisionDto,
  SubmitVariationRequestDto,
  PartialCancellationDto,
  DecideVariationDto
} from './dto/comprehensive.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalAuth } from '../auth/public.decorator';

// Identity comes only from JwtAuthGuard (signature-verified token, roles loaded from the database).
function extractUser(req: any) {
  return req.user || null;
}

@Controller()
@UseGuards(JwtAuthGuard)
export class ComprehensiveController {
  constructor(private readonly comprehensiveService: ComprehensiveService) {}

  // 1. DRAFTS
  @OptionalAuth()
  @Post(['comprehensive-bookings/drafts', 'api/v1/comprehensive-bookings/drafts'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async saveDraft(@Body() dto: SaveComprehensiveDraftDto, @Request() req: any) {
    const user = extractUser(req);
    return this.comprehensiveService.saveDraft(user?.id, dto);
  }

  @OptionalAuth()
  @Get(['comprehensive-bookings/drafts', 'api/v1/comprehensive-bookings/drafts'])
  async getDraft(@Query('token') guestToken: string | undefined, @Request() req: any) {
    const user = extractUser(req);
    return this.comprehensiveService.getDraft(user?.id, guestToken);
  }

  // 2. CREATE COMPREHENSIVE MULTI-VEHICLE BOOKING
  @OptionalAuth()
  @Post(['comprehensive-bookings', 'api/v1/comprehensive-bookings'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createComprehensiveBooking(
    @Body() dto: CreateComprehensiveBookingDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    return this.comprehensiveService.createComprehensiveBooking(user?.id, dto);
  }

  // 2b. LISTS
  @Get(['comprehensive-bookings/mine', 'api/v1/comprehensive-bookings/mine'])
  async mine(@Request() req: any) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    return this.comprehensiveService.list(user, { mine: true });
  }

  @Get(['admin/comprehensive-bookings', 'api/v1/admin/comprehensive-bookings'])
  async adminList(@Query('status') status: string, @Query('search') search: string, @Request() req: any) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    const allowed = ['admin', 'operations', 'dispatcher', 'finance', 'customer_support'];
    if (!user.roles.some((r: string) => allowed.includes(r))) throw new ForbiddenException(`Access denied. Requires one of: ${allowed.join(', ')}`);
    return this.comprehensiveService.list(user, { status, search });
  }

  // 3. GET COMPREHENSIVE BOOKING DETAILS
  @Get(['comprehensive-bookings/:referenceOrId', 'api/v1/comprehensive-bookings/:referenceOrId'])
  async getBookingDetails(@Param('referenceOrId') referenceOrId: string, @Request() req: any) {
    const user = extractUser(req);
    return this.comprehensiveService.getBookingDetails(user, referenceOrId);
  }

  // 4. ISSUE ITINERARY QUOTE (Staff)
  @Post([
    'comprehensive-bookings/:bookingId/quotes',
    'api/v1/comprehensive-bookings/:bookingId/quotes',
    'admin/comprehensive-bookings/:bookingId/quotes',
    'api/v1/admin/comprehensive-bookings/:bookingId/quotes'
  ])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async issueItineraryQuote(
    @Param('bookingId') bookingId: string,
    @Body() dto: CreateItineraryQuoteDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    const allowed = ['admin', 'operations', 'dispatcher', 'finance'];
    if (!user.roles.some((r: string) => allowed.includes(r))) {
      throw new ForbiddenException(`Access denied. Requires one of: ${allowed.join(', ')}`);
    }
    return this.comprehensiveService.issueItineraryQuote(user.id, bookingId, dto);
  }

  // 5. ACCEPT ITINERARY REVISION
  @Post(['comprehensive-bookings/:bookingId/accept', 'api/v1/comprehensive-bookings/:bookingId/accept'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async acceptItineraryRevision(
    @Param('bookingId') bookingId: string,
    @Body() dto: AcceptItineraryRevisionDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    return this.comprehensiveService.acceptItineraryRevision(user, bookingId, dto);
  }

  // 6. SUBMIT VARIATION REQUEST
  @Post(['comprehensive-bookings/:bookingId/variations', 'api/v1/comprehensive-bookings/:bookingId/variations'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async submitVariationRequest(
    @Param('bookingId') bookingId: string,
    @Body() dto: SubmitVariationRequestDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    return this.comprehensiveService.submitVariationRequest(user, bookingId, dto);
  }

  // 7. PARTIAL CANCELLATION
  @Post(['comprehensive-bookings/:bookingId/cancel-partial', 'api/v1/comprehensive-bookings/:bookingId/cancel-partial'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async partialCancellation(
    @Param('bookingId') bookingId: string,
    @Body() dto: PartialCancellationDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    return this.comprehensiveService.partialCancellation(user, bookingId, dto);
  }

  // 8. STAFF DECIDE A VARIATION REQUEST
  @Post(['admin/comprehensive-bookings/:bookingId/variations/:variationId/decide', 'api/v1/admin/comprehensive-bookings/:bookingId/variations/:variationId/decide'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async decideVariation(
    @Param('bookingId') bookingId: string,
    @Param('variationId') variationId: string,
    @Body() dto: DecideVariationDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    if (!user) throw new UnauthorizedException('Authentication token required.');
    const allowed = ['admin', 'operations', 'dispatcher'];
    if (!user.roles.some((r: string) => allowed.includes(r))) throw new ForbiddenException(`Access denied. Requires one of: ${allowed.join(', ')}`);
    return this.comprehensiveService.decideVariation(user, bookingId, variationId, dto.decision, dto.notes);
  }
}
