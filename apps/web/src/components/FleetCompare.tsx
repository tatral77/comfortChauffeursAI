import React from 'react';
import Link from 'next/link';
import { FUEL_LABELS, TRANSMISSION_LABELS, Vehicle } from '@comfort-chauffeurs/contracts';
import { money } from '../lib/siteConfig';

/** Side-by-side published specifications and reference rates. Nothing here is a verified capacity. */
export const FleetCompare: React.FC<{ vehicles: Vehicle[] }> = ({ vehicles }) => {
  const rows: Array<{ label: string; get: (v: Vehicle) => React.ReactNode }> = [
    { label: 'Category', get: (v) => v.category },
    { label: 'Published seats', get: (v) => v.publishedSeatLabel },
    { label: 'Published bags', get: (v) => v.publishedBagLabel || 'Not stated' },
    ...(vehicles.some((v) => v.fuelType) ? [{ label: 'Fuel', get: (v: Vehicle) => (v.fuelType ? FUEL_LABELS[v.fuelType] || v.fuelType : 'Not stated') }] : []),
    ...(vehicles.some((v) => v.transmission) ? [{ label: 'Transmission', get: (v: Vehicle) => (v.transmission ? TRANSMISSION_LABELS[v.transmission] || v.transmission : 'Not stated') }] : []),
    { label: 'Hourly rate (min. hours)', get: (v) => `${money(v.publishedHourlyRatePence)} (${v.publishedMinHours} hrs)` },
    { label: '10-hour day', get: (v) => money(v.priceSchedule.tenHourDayPence) },
    { label: 'Excess hour', get: (v) => money(v.priceSchedule.excessHourPence) },
    { label: 'Outside London', get: (v) => `${money(v.priceSchedule.outsideLondonPerMilePence)} / mile` },
    { label: 'Heathrow to Mayfair', get: (v) => `${money(v.priceSchedule.airportTransfersToMayfair.lhrPence)} + car park` },
    { label: 'Gatwick to Mayfair', get: (v) => `${money(v.priceSchedule.airportTransfersToMayfair.gatwickPence)} + car park` },
    { label: 'Stansted to Mayfair', get: (v) => `${money(v.priceSchedule.airportTransfersToMayfair.stanstedPence)} + car park` },
    { label: 'Luton to Mayfair', get: (v) => `${money(v.priceSchedule.airportTransfersToMayfair.lutonPence)} + car park` }
  ];

  return (
    <section aria-labelledby="compare-title" id="compare" style={{ marginTop: '64px' }}>
      <h2 id="compare-title" style={{ fontSize: 'clamp(1.6rem, 3vw, 2.2rem)', marginBottom: '8px' }}>Compare our vehicles</h2>
      <p style={{ color: 'var(--t-muted)', marginBottom: '20px' }}>
        Published specifications and reference rates side by side. Seats and bags are the published labels; our team
        confirms suitability for your passengers and luggage when confirming your booking.
      </p>
      <div className="compare-scroll" tabIndex={0} role="region" aria-label="Vehicle comparison table, scrolls horizontally on small screens">
        <table className="compare-table">
          <caption className="sr-only">Comparison of published specifications and reference rates</caption>
          <thead>
            <tr>
              <td />
              {vehicles.map((v) => (
                <th scope="col" key={v.slug}>
                  <Link href={`/our-fleet/${v.slug}`}>{v.displayName}</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {vehicles.map((v) => (<td key={v.slug}>{r.get(v)}</td>))}
              </tr>
            ))}
            <tr>
              <th scope="row"><span className="sr-only">Book</span></th>
              {vehicles.map((v) => (
                <td key={v.slug}>
                  <Link href={`/book?vehicle=${v.slug}`} className="btn btn-primary rates-book">
                    Book<span className="sr-only"> {v.displayName}</span>
                  </Link>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="rates-note">All prices are subject to VAT, car park and drop-off charges.</p>
    </section>
  );
};
