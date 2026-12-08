'use client';

import React, { useState } from 'react';
import AddressInput from '@/components/AddressInput';
import { staffCall } from '@/lib/staffApi';

export interface MapLocation {
  address: string;
  placeId: string;
  latitude: number | string | null;
  longitude: number | string | null;
}

const inp: React.CSSProperties = { width: '100%', padding: '8px 10px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.92rem', boxSizing: 'border-box' };
const lab: React.CSSProperties = { display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 4 };

/** Reads a position out of a pasted Google Maps link (…@51.47,-0.45…, …!3d51.47!4d-0.45…, or …?q=51.47,-0.45). */
export function coordinatesFromMapsLink(text: string): { latitude: number; longitude: number } | null {
  const t = decodeURIComponent(String(text || '').trim());
  const m = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || t.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) || t.match(/[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/) || t.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const latitude = Number(m[1]), longitude = Number(m[2]);
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180 ? { latitude, longitude } : null;
}

/**
 * The location box: search Google for the place (or paste a Google Maps link, or type the position), see it on the map and keep
 * the exact latitude and longitude with the address. The map is Google's own embedded map, so no key is needed in the browser.
 */
export default function MapLocationBox({ value, onChange }: { value: MapLocation; onChange: (next: MapLocation) => void }) {
  const [search, setSearch] = useState('');
  const [link, setLink] = useState('');
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const lat = value.latitude === null || value.latitude === '' ? NaN : Number(value.latitude);
  const lng = value.longitude === null || value.longitude === '' ? NaN : Number(value.longitude);
  const hasPosition = Number.isFinite(lat) && Number.isFinite(lng);

  const pick = async (text: string, placeId?: string) => {
    setSearch(text);
    if (!placeId) return;
    setBusy(true);
    setNote(null);
    try {
      const d = await staffCall('GET', `admin/airport-place?placeId=${encodeURIComponent(placeId)}`);
      onChange({ address: d.address || text, placeId: d.placeId, latitude: d.latitude, longitude: d.longitude });
      setNote({ text: `Location set from Google: ${d.latitude.toFixed(6)}, ${d.longitude.toFixed(6)}.`, ok: true });
    } catch (e: any) {
      setNote({ text: e.message || 'Could not read that place from Google. You can paste a Google Maps link or type the position instead.', ok: false });
    } finally {
      setBusy(false);
    }
  };

  const applyPastedLink = (text: string) => {
    setLink(text);
    const c = coordinatesFromMapsLink(text);
    if (c) { onChange({ ...value, latitude: c.latitude, longitude: c.longitude, placeId: value.placeId }); setNote({ text: `Position read from the link: ${c.latitude}, ${c.longitude}.`, ok: true }); }
    else if (text.trim()) setNote({ text: 'No position found in that link. Open the place in Google Maps and copy the full address bar link (not a short maps.app.goo.gl link).', ok: false });
  };

  const setNum = (key: 'latitude' | 'longitude', v: string) => onChange({ ...value, [key]: v === '' ? null : v });

  return (
    <div style={{ border: '1px solid var(--color-gold-border)', padding: 14, background: 'rgba(215,182,93,0.04)' }}>
      <div style={{ color: 'var(--color-gold)', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }}>Map location</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12 }}>
        <div>
          <label style={lab} htmlFor="ml-search">Search Google Maps</label>
          <AddressInput id="ml-search" className="" style={inp} value={search} onChange={pick} placeholder="e.g. Heathrow Airport Terminal 5" />
          <label style={{ ...lab, marginTop: 10 }} htmlFor="ml-link">Or paste a Google Maps link</label>
          <input id="ml-link" style={inp} value={link} onChange={(e) => applyPastedLink(e.target.value)} placeholder="https://www.google.com/maps/place/…" />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
            <div><label style={lab} htmlFor="ml-lat">Latitude</label><input id="ml-lat" style={inp} inputMode="decimal" value={value.latitude ?? ''} onChange={(e) => setNum('latitude', e.target.value)} placeholder="51.4700" /></div>
            <div><label style={lab} htmlFor="ml-lng">Longitude</label><input id="ml-lng" style={inp} inputMode="decimal" value={value.longitude ?? ''} onChange={(e) => setNum('longitude', e.target.value)} placeholder="-0.4543" /></div>
          </div>
          {busy && <p style={{ color: '#9AA4B2', fontSize: '0.8rem', margin: '8px 0 0' }}>Reading the place from Google…</p>}
          {note && <p role="status" style={{ color: note.ok ? '#4ADE80' : '#FBBF24', fontSize: '0.8rem', margin: '8px 0 0' }}>{note.text}</p>}
          {value.address && <p style={{ color: '#9AA4B2', fontSize: '0.8rem', margin: '8px 0 0' }}>Address stored: {value.address}</p>}
        </div>
        <div>
          {hasPosition ? (
            <>
              <iframe
                title="Airport location on Google Maps"
                src={`https://www.google.com/maps?q=${lat},${lng}&z=16&output=embed`}
                style={{ width: '100%', height: 230, border: '1px solid var(--color-border)' }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
              <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer" style={{ color: 'var(--color-gold)', fontSize: '0.8rem' }}>Open in Google Maps</a>
            </>
          ) : (
            <div style={{ height: 230, border: '1px dashed var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9AA4B2', fontSize: '0.85rem', textAlign: 'center', padding: 16 }}>
              Search for the airport or enter its latitude and longitude to see it on the map.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
