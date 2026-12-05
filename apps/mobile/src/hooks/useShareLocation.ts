import { useEffect } from 'react';
import * as Location from 'expo-location';
import { api } from '../api/client';

/** Journey states in which the customer can follow the car. Matches the server, which refuses positions at any other time. */
export const LIVE_STATES = ['en_route', 'arrived', 'passenger_onboard', 'in_progress'];

/**
 * While the chauffeur has this journey open and it is under way, send the phone's position about every 15 seconds so the customer can
 * follow the car. Nothing is sent when the journey is not live, when permission is refused, or when the app is closed (foreground only).
 * A failed send is ignored: the next position follows shortly, and the app never blocks the chauffeur's work on it.
 */
export function useShareLocation(jobId: string | undefined, status: string | undefined) {
  const live = !!jobId && !!status && LIVE_STATES.includes(status);
  useEffect(() => {
    if (!live || !jobId) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted' || cancelled) return;
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 15000, distanceInterval: 20 },
          (p) => {
            api
              .request(`/chauffeur/jobs/${jobId}/location`, {
                method: 'POST',
                body: JSON.stringify({
                  lat: p.coords.latitude,
                  lng: p.coords.longitude,
                  accuracy_m: p.coords.accuracy != null ? Math.round(p.coords.accuracy) : undefined,
                  heading_deg: p.coords.heading != null && p.coords.heading >= 0 ? Math.round(p.coords.heading) : undefined,
                  speed_mps: p.coords.speed != null && p.coords.speed >= 0 ? Math.round(p.coords.speed * 100) / 100 : undefined
                })
              })
              .catch(() => undefined);
          }
        );
        if (cancelled) sub.remove();
      } catch {
        /* location unavailable: the journey carries on without tracking */
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [live, jobId]);
}
