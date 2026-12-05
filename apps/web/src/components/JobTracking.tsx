'use client';

import React, { useEffect, useState } from 'react';
import { dispatchRequest } from '@/lib/api';

interface Tracking {
  available: boolean;
  status: string;
  reason?: string;
  position?: { lat: number; lng: number; recordedAt: string } | null;
  ageSeconds?: number;
  stale?: boolean;
}

const LABEL: Record<string, string> = { en_route: 'Your chauffeur is on the way', arrived: 'Your chauffeur has arrived', passenger_onboard: 'Journey under way', in_progress: 'Journey under way' };

/**
 * Follow the car while the journey is live. Shows the chauffeur's latest reported position on a map and refreshes every 10 seconds.
 * Nothing about the chauffeur beyond the car's position is shown, and nothing appears before the chauffeur is on the way or after the journey ends.
 */
export function JobTracking({ jobId }: { jobId: string }) {
  const [t, setT] = useState<Tracking | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => dispatchRequest('GET', `/tracking/jobs/${jobId}`).then((r) => live && setT(r as Tracking)).catch(() => live && setT(null));
    load();
    const timer = setInterval(load, 10000);
    return () => { live = false; clearInterval(timer); };
  }, [jobId]);

  if (!t || !t.available) return null;
  const p = t.position;
  const d = 0.004;
  const src = p ? `https://www.openstreetmap.org/export/embed.html?bbox=${p.lng - d},${p.lat - d},${p.lng + d},${p.lat + d}&layer=mapnik&marker=${p.lat},${p.lng}` : '';

  return (
    <section aria-label="Live journey tracking" style={{ display: 'grid', gap: '8px', padding: '12px', border: '1px solid #28313E', borderRadius: '8px', background: '#12171B' }}>
      <div style={{ color: '#D7B65D', fontWeight: 700 }}>{LABEL[t.status] || 'Journey under way'}</div>
      {!p && <div style={{ color: '#9CA3AF' }}>{t.reason || 'Waiting for the first position from the chauffeur.'}</div>}
      {p && (
        <>
          <iframe title="Chauffeur position" src={src} loading="lazy" referrerPolicy="no-referrer" style={{ width: '100%', height: '260px', border: 0, borderRadius: '6px' }} />
          <div style={{ color: t.stale ? '#FBBF24' : '#9CA3AF', fontSize: '0.8rem' }}>
            {t.stale ? 'The last position is a while old; the phone may have lost signal. ' : ''}Updated {t.ageSeconds != null && t.ageSeconds < 60 ? 'just now' : `${Math.round((t.ageSeconds || 0) / 60)} min ago`}.{' '}
            <a href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`} target="_blank" rel="noopener noreferrer" style={{ color: '#D7B65D' }}>Open a larger map</a>
          </div>
        </>
      )}
    </section>
  );
}
