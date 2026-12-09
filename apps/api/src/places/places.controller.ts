import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { PlacesService } from './places.service';
import { PricingService, QuoteInput } from './pricing.service';

/** Public by design: the booking forms (including guests) use these to suggest addresses and show the fare. Throttled. */
@Controller('api/v1/places')
export class PlacesController {
  constructor(private readonly places: PlacesService, private readonly pricing: PricingService) {}

  @Get('status')
  status() {
    return { enabled: this.places.enabled };
  }

  /** The business's Google rating and reviews for the home page. { available: false } until GOOGLE_PLACE_ID is set. */
  @Get('google-reviews')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  googleReviews() {
    return this.places.googleReviews();
  }

  @Get('autocomplete')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async autocomplete(@Query('q') q: string, @Query('session') session?: string) {
    return { suggestions: await this.places.autocomplete(q, session) };
  }

  /** The optional services a booking form can offer (Windsor Suite, meet and greet, ...), with prices before VAT. */
  @Get('services')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  services(@Query('airport') airport?: string, @Query('serviceType') serviceType?: string) {
    return this.pricing.offeredServices(airport, serviceType);
  }

  /** The fare for a booking: by miles (with the empty return, or both ways) or by hours, with VAT on its own line. */
  @Post('quote')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  quote(@Body() b: QuoteInput) {
    return this.pricing.quote(b || {});
  }
}
