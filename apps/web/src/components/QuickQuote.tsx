'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';

export const QUOTE_PREFILL_KEY = 'cc_quote_prefill';

const TABS = [
  { value: 'point-to-point', label: 'Point to point' },
  { value: 'airport-pickup', label: 'Airport pickup' },
  { value: 'airport-dropoff', label: 'Airport drop-off' },
  { value: 'hourly-hire', label: 'Hourly hire' }
] as const;

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Compact journey starter on the home page. It does not submit anything: it hands the entries to
 * the booking form via sessionStorage (cleared when read, never put in the URL or kept long-term).
 */
export const QuickQuote: React.FC = () => {
  const router = useRouter();
  const [service, setService] = useState<(typeof TABS)[number]['value']>('point-to-point');
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [when, setWhen] = useState('');
  const [minWhen, setMinWhen] = useState('');

  useEffect(() => {
    const t = new Date();
    t.setMinutes(t.getMinutes() + 60);
    setMinWhen(toLocalInput(t));
  }, []);

  const isHourly = service === 'hourly-hire';
  const isArrival = service === 'airport-pickup';
  const isDeparture = service === 'airport-dropoff';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      sessionStorage.setItem(
        QUOTE_PREFILL_KEY,
        JSON.stringify({
          serviceType: service,
          pickupAddress: pickup.trim().slice(0, 300),
          dropoffAddress: isHourly ? pickup.trim().slice(0, 300) : dropoff.trim().slice(0, 300),
          pickupDateTime: when
        })
      );
    } catch {
      /* storage unavailable: the visitor simply fills the form in */
    }
    router.push('/book');
  };

  return (
    <section className="quote-wrap" aria-labelledby="quick-quote-title">
      <div className="container">
        <form className="quote-card" onSubmit={submit}>
          <h2 id="quick-quote-title" className="quote-title">
            Plan your journey
          </h2>

          <div role="tablist" aria-label="Journey type" className="quote-tabs">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={service === t.value}
                className={`quote-tab${service === t.value ? ' is-active' : ''}`}
                onClick={() => setService(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="quote-fields">
            <div className="quote-field">
              <label htmlFor="qq-pickup">{isArrival ? 'Arriving at (airport / terminal)' : isHourly ? 'Start address' : 'Pickup address'}</label>
              <input
                id="qq-pickup"
                type="text"
                autoComplete="street-address"
                required
                maxLength={300}
                placeholder={isArrival ? 'e.g. Heathrow Terminal 5' : 'Address or postcode'}
                value={pickup}
                onChange={(e) => setPickup(e.target.value)}
              />
            </div>
            {!isHourly && (
              <div className="quote-field">
                <label htmlFor="qq-dropoff">{isDeparture ? 'Departing from (airport / terminal)' : 'Drop-off address'}</label>
                <input
                  id="qq-dropoff"
                  type="text"
                  required
                  maxLength={300}
                  placeholder={isDeparture ? 'e.g. Gatwick North Terminal' : 'Address or postcode'}
                  value={dropoff}
                  onChange={(e) => setDropoff(e.target.value)}
                />
              </div>
            )}
            <div className="quote-field">
              <label htmlFor="qq-when">Pickup date &amp; time (London)</label>
              <input id="qq-when" type="datetime-local" required min={minWhen} value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary quote-submit">
              Continue to booking <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="quote-note">
            This starts a booking request. Your booking is subject to availability and confirmation by Comfort Chauffeurs.{' '}
            Need several vehicles or an event? <a href="/book/comprehensive" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>Plan an event booking</a>.
          </p>
        </form>
      </div>
    </section>
  );
};
