import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

export interface PlaceSuggestion { placeId: string; description: string }
export interface RouteResult { miles: number; minutes: number }
export interface PlaceDetails { placeId: string; name: string | null; address: string | null; latitude: number; longitude: number }
export interface Waypoint { placeId?: string; address?: string }

/** Talks to Google Places (New) and Routes. The key stays on the server and is never sent to the browser. */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);

  get enabled(): boolean {
    return !!process.env.GOOGLE_MAPS_API_KEY;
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
