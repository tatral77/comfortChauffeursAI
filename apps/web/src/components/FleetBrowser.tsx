'use client';

import React, { useMemo, useState } from 'react';
import { FUEL_LABELS, TRANSMISSION_LABELS, Vehicle } from '@comfort-chauffeurs/contracts';
import { VehicleCard } from './VehicleCard';
import { FleetCompare } from './FleetCompare';

type Sort = 'default' | 'price-asc' | 'price-desc' | 'seats-desc';

const seatsOf = (v: Vehicle): number => {
  const n = parseInt(v.publishedSeatLabel, 10);
  return Number.isFinite(n) ? n : v.verifiedPassengerCapacity ?? 0;
};

const distinct = <T,>(list: T[]): T[] => Array.from(new Set(list.filter((x) => x !== null && x !== undefined && x !== ''))) as T[];

/**
 * Fleet listing with filters (category, seats, fuel, transmission) and sorting. A filter only appears when
 * the fleet has at least two different values for it, so it never offers a choice that changes nothing.
 */
export const FleetBrowser: React.FC<{ vehicles: Vehicle[] }> = ({ vehicles }) => {
  const [category, setCategory] = useState('');
  const [minSeats, setMinSeats] = useState('');
  const [fuel, setFuel] = useState('');
  const [transmission, setTransmission] = useState('');
  const [sort, setSort] = useState<Sort>('default');

  const categories = useMemo(() => distinct(vehicles.map((v) => v.category)).sort(), [vehicles]);
  const seatSteps = useMemo(() => distinct(vehicles.map(seatsOf).filter((n) => n > 0)).sort((a, b) => a - b), [vehicles]);
  const fuels = useMemo(() => distinct(vehicles.map((v) => v.fuelType || '')), [vehicles]);
  const transmissions = useMemo(() => distinct(vehicles.map((v) => v.transmission || '')), [vehicles]);

  const shown = useMemo(() => {
    const list = vehicles.filter(
      (v) =>
        (!category || v.category === category) &&
        (!minSeats || seatsOf(v) >= parseInt(minSeats, 10)) &&
        (!fuel || v.fuelType === fuel) &&
        (!transmission || v.transmission === transmission)
    );
    const by: Record<Sort, ((a: Vehicle, b: Vehicle) => number) | null> = {
      default: null,
      'price-asc': (a, b) => a.publishedHourlyRatePence - b.publishedHourlyRatePence,
      'price-desc': (a, b) => b.publishedHourlyRatePence - a.publishedHourlyRatePence,
      'seats-desc': (a, b) => seatsOf(b) - seatsOf(a)
    };
    const cmp = by[sort];
    return cmp ? [...list].sort(cmp) : list;
  }, [vehicles, category, minSeats, fuel, transmission, sort]);

  const active = !!(category || minSeats || fuel || transmission || sort !== 'default');
  const reset = () => {
    setCategory('');
    setMinSeats('');
    setFuel('');
    setTransmission('');
    setSort('default');
  };

  const showFilters = categories.length > 1 || seatSteps.length > 1 || fuels.length > 1 || transmissions.length > 1 || vehicles.length > 1;

  return (
    <div>
      {showFilters && (
        <form
          className="fleet-filters"
          aria-label="Filter and sort the fleet"
          onSubmit={(e) => e.preventDefault()}
        >
          {categories.length > 1 && (
            <div className="form-group">
              <label className="form-label" htmlFor="ff-category">Type</label>
              <select id="ff-category" className="form-select" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All types</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}
          {seatSteps.length > 1 && (
            <div className="form-group">
              <label className="form-label" htmlFor="ff-seats">Seats</label>
              <select id="ff-seats" className="form-select" value={minSeats} onChange={(e) => setMinSeats(e.target.value)}>
                <option value="">Any number</option>
                {seatSteps.map((n) => <option key={n} value={n}>{n}+ seats</option>)}
              </select>
            </div>
          )}
          {fuels.length > 1 && (
            <div className="form-group">
              <label className="form-label" htmlFor="ff-fuel">Fuel</label>
              <select id="ff-fuel" className="form-select" value={fuel} onChange={(e) => setFuel(e.target.value)}>
                <option value="">Any fuel</option>
                {fuels.map((f) => <option key={f} value={f}>{FUEL_LABELS[f] || f}</option>)}
              </select>
            </div>
          )}
          {transmissions.length > 1 && (
            <div className="form-group">
              <label className="form-label" htmlFor="ff-transmission">Transmission</label>
              <select id="ff-transmission" className="form-select" value={transmission} onChange={(e) => setTransmission(e.target.value)}>
                <option value="">Any</option>
                {transmissions.map((t) => <option key={t} value={t}>{TRANSMISSION_LABELS[t] || t}</option>)}
              </select>
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="ff-sort">Sort by</label>
            <select id="ff-sort" className="form-select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="default">Recommended</option>
              <option value="price-asc">Hourly rate: low to high</option>
              <option value="price-desc">Hourly rate: high to low</option>
              <option value="seats-desc">Most seats</option>
            </select>
          </div>
        </form>
      )}

      <div className="fleet-count" role="status" aria-live="polite">
        <span>
          Showing {shown.length} of {vehicles.length} vehicle{vehicles.length === 1 ? '' : 's'}
        </span>
        {active && (
          <button type="button" className="link-accent" onClick={reset} style={{ background: 'none', border: 0, cursor: 'pointer', font: 'inherit' }}>
            Clear filters
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="fleet-empty">
          <p>No vehicle matches those filters. Try fewer filters, or call us and we will recommend a vehicle for your journey.</p>
          <button type="button" className="btn btn-outline-gold" onClick={reset}>Clear filters</button>
        </div>
      ) : (
        <>
          <div className="grid-2" style={{ gap: '36px', marginBottom: '56px' }}>
            {shown.map((v) => (
              <VehicleCard key={v.slug} vehicle={v} />
            ))}
          </div>
          <FleetCompare vehicles={shown} />
        </>
      )}
    </div>
  );
};
