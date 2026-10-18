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
  PartialCancellationDto
} from './dto/comprehensive.dto';
import { verifyJwt } from '../auth/jwt.util';

function extractUser(req: any) {
  if (req.user) return req.user;
  const auth = req.headers?.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const decoded = verifyJwt(auth.substring(7));
    if (decoded && decoded.sub) {
      return { id: decoded.sub, email: decoded.email, roles: decoded.roles || [] };
    }
  }
  return null;
}

@Controller()
export class ComprehensiveController {
  constructor(private readonly comprehensiveService: ComprehensiveService) {}

  // 1. DRAFTS
  @Post(['comprehensive-bookings/drafts', 'api/v1/comprehensive-bookings/drafts'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true }))
  async saveDraft(@Body() dto: SaveComprehensiveDraftDto, @Request() req: any) {
    const user = extractUser(req);
    return this.comprehensiveService.saveDraft(user?.id, dto);
  }

  @Get(['comprehensive-bookings/drafts', 'api/v1/comprehensive-bookings/drafts'])
  async getDraft(@Query('token') guestToken: string | undefined, @Request() req: any) {
    const user = extractUser(req);
    return this.comprehensiveService.getDraft(user?.id, guestToken);
  }

  // 2. CREATE COMPREHENSIVE MULTI-VEHICLE BOOKING
  @Post(['comprehensive-bookings', 'api/v1/comprehensive-bookings'])
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  async createComprehensiveBooking(
    @Body() dto: CreateComprehensiveBookingDto,
    @Request() req: any
  ) {
    const user = extractUser(req);
    return this.comprehensiveService.createComprehensiveBooking(user?.id, dto);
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
    return this.comprehensiveService.acceptItineraryRevision(user.id, bookingId, dto);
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
    return this.comprehensiveService.submitVariationRequest(user.id, bookingId, dto);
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
    return this.comprehensiveService.partialCancellation(user.id, bookingId, dto);
  }
}
