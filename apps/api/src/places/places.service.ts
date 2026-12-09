import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

export interface PlaceSuggestion { placeId: string; description: string }
export interface RouteResult { miles: number; minutes: number }
export interface PlaceDetails { placeId: string; name: string | null; address: string | null; latitude: number; longitude: number }
export interface Waypoint { placeId?: string; address?: string }
export interface GoogleReview { author: string; rating: number; text: string; when: string }
export interface GoogleReviews { available: boolean; rating?: number; total?: number; mapsUrl?: string; writeReviewUrl?: string; reviews?: GoogleReview[] }

/** Talks to Google Places (New) and Routes. The key stays on the server and is never sent to the browser. */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);

  get enabled(): boolean {
    return !!process.env.GOOGLE_MAPS_API_KEY;
  }

  private reviewsCache: { at: number; ttl: number; value: GoogleReviews } | null = null;

  /**
   * The business's Google rating and the reviews Google returns for it (up to five), for the home page. Needs GOOGLE_PLACE_ID (the
   * business's own place on Google) as well as the Maps key. Kept in memory for 12 hours (10 minutes after a failure), so the page
   * never waits on Google and the cost stays small. Reviews are shown exactly as Google returns them: nothing is filtered out.
   */
  async googleReviews(): Promise<GoogleReviews> {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    const placeId = (process.env.GOOGLE_PLACE_ID || '').trim();
    if (!key || !/^[\w-]{10,300}$/.test(placeId)) return { available: false };
    const now = Date.now();
    if (this.reviewsCache && now - this.reviewsCache.at < this.reviewsCache.ttl) return this.reviewsCache.value;
    const fail = (): GoogleReviews => {
      this.reviewsCache = { at: now, ttl: 10 * 60_000, value: this.reviewsCache?.value?.available ? this.reviewsCache.value : { available: false } };
      return this.reviewsCache.value;
    };
    try {
      const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=en-GB`, {
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews.rating,reviews.text.text,reviews.originalText.text,reviews.authorAttribution.displayName,reviews.relativePublishTimeDescription' },
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) {
        this.logger.warn(`Google reviews ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
        return fail();
      }
      const p: any = await res.json();
      if (typeof p?.rating !== 'number') return fail();
      const value: GoogleReviews = {
        available: true,
        rating: Math.round(p.rating * 10) / 10,
        total: Number(p.userRatingCount) || 0,
        mapsUrl: typeof p.googleMapsUri === 'string' && p.googleMapsUri.startsWith('https://') ? p.googleMapsUri : `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`,
        writeReviewUrl: `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`,
        reviews: (Array.isArray(p.reviews) ? p.reviews : [])
          .map((r: any) => ({ author: String(r?.authorAttribution?.displayName || 'Google user').slice(0, 80), rating: Math.min(5, Math.max(1, Math.round(Number(r?.rating) || 0))), text: String(r?.text?.text || r?.originalText?.text || '').slice(0, 600), when: String(r?.relativePublishTimeDescription || '').slice(0, 40) }))
          .filter((r: GoogleReview) => r.rating >= 1 && r.text.trim().length > 0)
          .slice(0, 5)
      };
      this.reviewsCache = { at: now, ttl: 12 * 3600_000, value };
      return value;
    } catch (e: any) {
      this.logger.warn(`Google reviews request failed: ${e?.message}`);
      return fail();
    }
  }

  async autocomplete(input: string, sessionToken?: string): Promise<PlaceSuggestion[]> {
    const q = String(input || '').trim().slice(0, 200);
    if (q.length < 3) return [];
    const body: any = { input: q, includedRegionCodes: ['gb'], languageCode: 'en-GB' };
    if (sessionToken && /^[\w-]{8,64}$/.test(sessionToken)) body.sessionToken = sessionToken;
    const res = await this.post(
      'https://places.googleapis.com/v1/places:autocomplete',
      body,
      'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text'
    );
    return (res.suggestions || [])
      .map((s: any) => s.placePrediction)
      .filter((p: any) => p?.placeId && p?.text?.text)
      .slice(0, 6)
      .map((p: any) => ({ placeId: p.placeId, description: String(p.text.text) }));
  }

  /** The exact position and address of a place Google suggested, for storing an airport's location. */
  async details(placeId: string): Promise<PlaceDetails> {
    const id = String(placeId || '').trim();
    if (!/^[\w-]{10,300}$/.test(id)) throw new BadRequestException('Choose a place from the suggestions.');
    const key = process.env.GOOGLE_MAPS_API_KEY;
    if (!key) throw new ServiceUnavailableException('Address lookup is not set up.');
    let res: Response;
    try {
      res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'id,displayName.text,formattedAddress,location' },
        signal: AbortSignal.timeout(10000)
      });
    } catch (e: any) {
      this.logger.warn(`Google request failed: ${e?.message}`);
      throw new ServiceUnavailableException('Address lookup is temporarily unavailable.');
    }
    if (!res.ok) {
      this.logger.warn(`Google ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
      throw new ServiceUnavailableException('Could not read that place from Google.');
    }
    const p: any = await res.json();
    const lat = p?.location?.latitude, lng = p?.location?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') throw new BadRequestException('Google has no exact position for that place.');
    return { placeId: id, name: p?.displayName?.text || null, address: p?.formattedAddress || null, latitude: lat, longitude: lng };
  }

  async route(origin: Waypoint, destination: Waypoint): Promise<RouteResult> {
    const wp = (w: Waypoint) => {
      if (w?.placeId) return { placeId: String(w.placeId).slice(0, 300) };
      if (w?.address && w.address.trim()) return { address: w.address.trim().slice(0, 300) };
      throw new BadRequestException('Enter both a pickup and a drop-off address.');
    };
    const res = await this.post(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      { origin: wp(origin), destination: wp(destination), travelMode: 'DRIVE', routingPreference: 'TRAFFIC_UNAWARE', regionCode: 'GB', units: 'IMPERIAL' },
      'routes.distanceMeters,routes.duration'
    );
    const r = res.routes?.[0];
    if (!r || typeof r.distanceMeters !== 'number') throw new BadRequestException('We could not find a driving route between those addresses.');
    const seconds = parseInt(String(r.duration || '0').replace('s', ''), 10) || 0;
    return { miles: Math.round((r.distanceMeters / 1609.344) * 10) / 10, minutes: Math.round(seconds / 60) };
  }

  private async post(url: string, body: any, fieldMask: string): Promise<any> {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    if (!key) throw new ServiceUnavailableException('Address lookup is not set up.');
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fieldMask },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000)
      });
    } catch (e: any) {
      this.logger.warn(`Google request failed: ${e?.message}`);
      throw new ServiceUnavailableException('Address lookup is temporarily unavailable.');
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      this.logger.warn(`Google ${res.status}: ${text.slice(0, 300)}`);
      throw new ServiceUnavailableException('Address lookup is temporarily unavailable.');
    }
    return res.json();
  }
}
