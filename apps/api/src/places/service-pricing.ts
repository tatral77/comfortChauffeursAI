/**
 * Prices for airport services (Windsor Suite, meet and greet, buggy, porter). Each airport has its own rate for a service, in one of
 * these models. Money is in pence. A rate says whether its figures include VAT; either way the result shows net, VAT and total, and
 * when the figures include VAT the total is exactly the figure entered (VAT is split out of it, not added to a rounded net).
 */
import { DEFAULT_VAT, VatConfig, vatOn } from './fare-calculator';

export type ServiceModel = 'fixed' | 'per_unit' | 'per_passenger' | 'base_plus_extra' | 'bands' | 'none';
export const SERVICE_MODELS: ServiceModel[] = ['fixed', 'per_unit', 'per_passenger', 'base_plus_extra', 'bands', 'none'];

export interface Band { from: number; to: number; pence: number }
export interface ServiceRate {
  model: ServiceModel;
  vatIncluded: boolean;
  params: { pence?: number; basePence?: number; includedPassengers?: number; extraPence?: number; bands?: Band[] };
}

export interface ServicePrice { quantity: number; netPence: number; vatPence: number; totalPence: number; description: string }

const round = (n: number) => Math.round(n + 1e-7);
const gbp = (p: number) => `£${(p / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The smallest and largest group a rate prices, or null when any size is allowed. */
export function passengerRange(rate: ServiceRate): { min: number; max: number } | null {
  if (rate.model !== 'bands') return null;
  const b = rate.params.bands || [];
  return b.length ? { min: Math.min(...b.map((x) => x.from)), max: Math.max(...b.map((x) => x.to)) } : null;
}

/** The price of a service for a booking, or an error message when it cannot be priced (for example a group too large). */
export function priceService(
  name: string, unitLabel: string | null, maxQuantity: number, rate: ServiceRate, passengers: number, quantity: number, vat: VatConfig = DEFAULT_VAT
): ServicePrice | { error: string } {
  const p = Math.max(1, Math.trunc(passengers || 1));
  const q = Math.max(1, Math.trunc(quantity || 1));
  let gross = 0;
  let qty = 1;
  let description = name;
  const prm = rate.params || {};
  switch (rate.model) {
    case 'fixed':
      gross = prm.pence || 0;
      break;
    case 'per_unit': {
      if (q > maxQuantity) return { error: `${name}: you can choose up to ${maxQuantity} ${unitLabel || 'unit'}${maxQuantity === 1 ? '' : 's'}.` };
      qty = q;
      gross = (prm.pence || 0) * q;
      description = `${name}: ${q} ${unitLabel || 'unit'}${q === 1 ? '' : 's'} at ${gbp(prm.pence || 0)} each`;
      break;
    }
    case 'per_passenger':
      qty = p;
      gross = (prm.pence || 0) * p;
      description = `${name}: ${p} passenger${p === 1 ? '' : 's'} at ${gbp(prm.pence || 0)} each`;
      break;
    case 'base_plus_extra': {
      const inc = prm.includedPassengers || 0;
      const extra = Math.max(0, p - inc);
      qty = p;
      gross = (prm.basePence || 0) + extra * (prm.extraPence || 0);
      description = `${name}: ${p} passenger${p === 1 ? '' : 's'}, ${gbp(prm.basePence || 0)} for up to ${inc}${extra ? ` plus ${extra} extra at ${gbp(prm.extraPence || 0)} each` : ''}`;
      break;
    }
    case 'bands': {
      const band = (prm.bands || []).find((b) => p >= b.from && p <= b.to);
      if (!band) {
        const r = passengerRange(rate);
        return { error: `${name} is for groups of ${r ? `${r.min} to ${r.max}` : 'certain sizes'} passengers.` };
      }
      qty = p;
      gross = band.pence;
      description = `${name}: group of ${p} passenger${p === 1 ? '' : 's'} (band ${band.from}-${band.to})`;
      break;
    }
    default:
      return { error: `${name} is not offered here.` };
  }
  const taxable = vat.taxable.service !== false;
  let net: number;
  let vatPence: number;
  if (rate.vatIncluded) {
    net = taxable ? round(gross / (1 + vat.ratePercent / 100)) : gross;
    vatPence = gross - net;
  } else {
    net = gross;
    vatPence = vatOn(net, 'service', vat);
  }
  return { quantity: qty, netPence: net, vatPence, totalPence: net + vatPence, description };
}

/** A plain description of a rate for a booking form or the admin list. */
export function serviceSummary(rate: ServiceRate, unitLabel?: string | null): string {
  const prm = rate.params || {};
  const vat = rate.vatIncluded ? ' (VAT included)' : ' + VAT';
  switch (rate.model) {
    case 'fixed': return `${gbp(prm.pence || 0)}${vat}`;
    case 'per_unit': return `${gbp(prm.pence || 0)}${vat} per ${unitLabel || 'unit'}`;
    case 'per_passenger': return `${gbp(prm.pence || 0)}${vat} per passenger`;
    case 'base_plus_extra': return `${gbp(prm.basePence || 0)}${vat} for up to ${prm.includedPassengers || 0} passengers, then ${gbp(prm.extraPence || 0)}${vat} for each extra passenger`;
    case 'bands': return (prm.bands || []).map((b) => `${b.from === b.to ? b.from : `${b.from}-${b.to}`} passengers ${gbp(b.pence)}`).join('; ') + (rate.vatIncluded ? ' (VAT included)' : ' + VAT');
    default: return 'Not offered';
  }
}

/** Checks and cleans the figures an administrator entered for a rate. Throws a message for the administrator. */
export function cleanRateParams(model: string, raw: any): ServiceRate['params'] {
  const money = (v: any, label: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 100_000_000) throw new Error(`${label} must be a whole number of pence, zero or more.`);
    return n;
  };
  const prm = raw || {};
  switch (model) {
    case 'fixed':
    case 'per_unit':
    case 'per_passenger':
      return { pence: money(prm.pence, 'The price') };
    case 'base_plus_extra': {
      const included = Number(prm.includedPassengers);
      if (!Number.isInteger(included) || included < 1 || included > 100) throw new Error('Passengers included in the base price must be a whole number from 1 to 100.');
      return { basePence: money(prm.basePence, 'The base price'), includedPassengers: included, extraPence: money(prm.extraPence, 'The price for each extra passenger') };
    }
    case 'bands': {
      const bands: Band[] = (Array.isArray(prm.bands) ? prm.bands : []).map((b: any) => ({ from: Number(b.from), to: Number(b.to), pence: money(b.pence, 'Each band price') }));
      if (!bands.length) throw new Error('Add at least one group size band.');
      bands.sort((a, b) => a.from - b.from);
      bands.forEach((b, i) => {
        if (!Number.isInteger(b.from) || !Number.isInteger(b.to) || b.from < 1 || b.to < b.from || b.to > 100) throw new Error('Each band needs a first and last passenger number, from 1 upwards.');
        if (i > 0 && b.from <= bands[i - 1].to) throw new Error('Group size bands must not overlap.');
      });
      return { bands };
    }
    case 'none':
      return {};
    default:
      throw new Error('Choose how the service is priced.');
  }
}
