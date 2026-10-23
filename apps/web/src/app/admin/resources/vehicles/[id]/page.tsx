'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import ListingEditor from '@/components/admin/ListingEditor';
import { Area, Check, Grid, Notice, Section, Select, Text, buttonGhost, buttonGold, dateOnly, lines, penceToPounds, poundsToPence } from '@/components/admin/fleetForm';
import { AdminListing, createFleetVehicle, getFleetVehicle, listListings, updateFleetVehicle } from '@/lib/fleetAdmin';
import { LoadingState } from '@/components/LoadingState';

type F = Record<string, string>;

const DEFAULT_AMENITIES = 'Complimentary Wi-Fi\nChilled Bottled Water\nDevice Chargers\nPristine Leather Interior';

const EMPTY: F = {
  registration_plate: '', make: 'Mercedes-Benz', model: '', year: String(new Date().getFullYear()), colour: '', vin: '',
  fuel_type: '', transmission: '', seating_capacity: '3', large_luggage_capacity: '2', cabin_luggage_capacity: '2',
  odometer_miles: '', ulez_compliant: '', operating_status: 'active', ownership_type: 'owned', amenities: DEFAULT_AMENITIES,
  mot_expiry_date: '', mot_last_test_date: '', mot_certificate_number: '', road_tax_expiry_date: '',
  insurance_expiry_date: '', insurance_provider: '', insurance_policy_number: '',
  phv_licence_number: '', phv_licence_expiry_date: '',
  last_service_date: '', next_service_due_date: '', next_service_due_miles: '',
  purchase_date: '', purchase_price: '', finance_provider: '', finance_monthly: '', finance_end_date: '', notes: ''
};

const fromRow = (r: Record<string, any>): F => {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  return {
    registration_plate: s(r.registration_plate), make: s(r.make), model: s(r.model), year: s(r.year), colour: s(r.colour), vin: s(r.vin),
    fuel_type: s(r.fuel_type), transmission: s(r.transmission), seating_capacity: s(r.seating_capacity),
    large_luggage_capacity: s(r.large_luggage_capacity), cabin_luggage_capacity: s(r.cabin_luggage_capacity),
    odometer_miles: s(r.odometer_miles), ulez_compliant: r.ulez_compliant === null || r.ulez_compliant === undefined ? '' : r.ulez_compliant ? 'yes' : 'no',
    operating_status: s(r.operating_status), ownership_type: s(r.ownership_type),
    amenities: (Array.isArray(r.amenities) ? r.amenities : []).join('\n'),
    mot_expiry_date: dateOnly(r.mot_expiry_date), mot_last_test_date: dateOnly(r.mot_last_test_date), mot_certificate_number: s(r.mot_certificate_number),
    road_tax_expiry_date: dateOnly(r.road_tax_expiry_date), insurance_expiry_date: dateOnly(r.insurance_expiry_date),
    insurance_provider: s(r.insurance_provider), insurance_policy_number: s(r.insurance_policy_number),
    phv_licence_number: s(r.phv_licence_number), phv_licence_expiry_date: dateOnly(r.phv_licence_expiry_date),
    last_service_date: dateOnly(r.last_service_date), next_service_due_date: dateOnly(r.next_service_due_date), next_service_due_miles: s(r.next_service_due_miles),
    purchase_date: dateOnly(r.purchase_date), purchase_price: penceToPounds(r.purchase_price_pence), finance_provider: s(r.finance_provider),
    finance_monthly: penceToPounds(r.finance_monthly_pence), finance_end_date: dateOnly(r.finance_end_date), notes: s(r.notes)
  };
};

const optStr = (v: string) => (v.trim() === '' ? null : v.trim());
const optInt = (v: string) => (v.trim() === '' ? null : parseInt(v, 10));
const optDate = (v: string) => (v === '' ? null : v);

function toPayload(f: F, listingId: string) {
  return {
    marketing_vehicle_id: listingId || null,
    registration_plate: f.registration_plate.trim().toUpperCase(),
    make: f.make.trim(),
    model: f.model.trim(),
    year: parseInt(f.year, 10),
    colour: f.colour.trim(),
    seating_capacity: parseInt(f.seating_capacity, 10),
    large_luggage_capacity: parseInt(f.large_luggage_capacity || '0', 10),
    cabin_luggage_capacity: parseInt(f.cabin_luggage_capacity || '0', 10),
    operating_status: f.operating_status,
    ownership_type: f.ownership_type,
    amenities: lines(f.amenities),
    mot_expiry_date: f.mot_expiry_date,
    insurance_expiry_date: f.insurance_expiry_date,
    phv_licence_expiry_date: f.phv_licence_expiry_date,
    phv_licence_number: f.phv_licence_number.trim(),
    notes: optStr(f.notes),
    vin: optStr(f.vin),
    fuel_type: optStr(f.fuel_type),
    transmission: optStr(f.transmission),
    odometer_miles: optInt(f.odometer_miles),
    ulez_compliant: f.ulez_compliant === '' ? null : f.ulez_compliant === 'yes',
    mot_last_test_date: optDate(f.mot_last_test_date),
    mot_certificate_number: optStr(f.mot_certificate_number),
    road_tax_expiry_date: optDate(f.road_tax_expiry_date),
    insurance_provider: optStr(f.insurance_provider),
    insurance_policy_number: optStr(f.insurance_policy_number),
    last_service_date: optDate(f.last_service_date),
    next_service_due_date: optDate(f.next_service_due_date),
    next_service_due_miles: optInt(f.next_service_due_miles),
    purchase_date: optDate(f.purchase_date),
    purchase_price_pence: f.purchase_price === '' ? null : poundsToPence(f.purchase_price),
    finance_provider: optStr(f.finance_provider),
    finance_monthly_pence: f.finance_monthly === '' ? null : poundsToPence(f.finance_monthly),
    finance_end_date: optDate(f.finance_end_date)
  };
}

/** Expiry colour: red when past, amber within 30 days. */
function expiryHint(date: string): string | undefined {
  if (!date) return undefined;
  const days = Math.ceil((new Date(`${date}T00:00:00`).getTime() - Date.now()) / 86400000);
  if (days < 0) return `Expired ${-days} day${days === -1 ? '' : 's'} ago`;
  if (days <= 30) return `Expires in ${days} day${days === 1 ? '' : 's'}`;
  return undefined;
}

export default function FleetVehiclePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [vehicleId, setVehicleId] = useState<string | null>(params.id === 'new' ? null : params.id);
  const [f, setF] = useState<F>(EMPTY);
  const [listings, setListings] = useState<AdminListing[]>([]);
  const [listingId, setListingId] = useState<string>(''); // '' none, 'new', or an id
  const [editorKey, setEditorKey] = useState(0);
  const [loading, setLoading] = useState(params.id !== 'new');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const text = (k: string, label: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> & { hint?: string } = {}) => (
    <Text label={label} value={f[k]} onChange={(e) => set(k, e.target.value)} {...extra} />
  );
  const date = (k: string, label: string, required = false) => (
    <Text label={label + (required ? ' *' : '')} type="date" required={required} value={f[k]} onChange={(e) => set(k, e.target.value)} hint={expiryHint(f[k])} />
  );

  useEffect(() => {
    (async () => {
      try {
        const [ls, row] = await Promise.all([listListings(), vehicleId ? getFleetVehicle(vehicleId) : Promise.resolve(null)]);
        setListings(ls);
        if (row) {
          setF(fromRow(row));
          setListingId(row.marketing_vehicle_id || '');
        }
      } catch (e: any) {
        setMsg({ type: 'error', text: e.message });
      } finally {
        setLoading(false);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const payload = toPayload(f, listingId === 'new' ? '' : listingId);
      if (listingId === 'new') {
        setMsg({ type: 'error', text: 'Save the website listing below first, then save the vehicle so the two can be linked.' });
        return;
      }
      if (vehicleId) {
        const row = await updateFleetVehicle(vehicleId, payload);
        setF(fromRow(row));
        setMsg({ type: 'success', text: `Vehicle ${row.registration_plate} saved.` });
      } else {
        const row = await createFleetVehicle(payload);
        setVehicleId(row.id);
        setF(fromRow(row));
        window.history.replaceState(null, '', `/admin/resources/vehicles/${row.id}`);
        setMsg({ type: 'success', text: `Vehicle ${row.registration_plate} added to the fleet.` });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  if (loading) return <LoadingState message="Loading vehicle..." />;

  return (
    <div style={{ maxWidth: '1000px' }}>
      <Link href="/admin/resources" style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>&larr; Fleet &amp; Resources</Link>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: '8px 0 4px' }}>
        {vehicleId ? `Edit vehicle ${f.registration_plate}` : 'Add fleet vehicle'}
      </h1>
      <p style={{ color: '#9CA3AF', margin: '0 0 20px', fontSize: '0.9rem' }}>
        Part 1 is private to staff. Part 2 is what customers see on the website, including the photo gallery.
      </p>

      {msg && <Notice type={msg.type}>{msg.text}</Notice>}

      <form onSubmit={save}>
        <Section title="Part 1: Vehicle record (admin only)" hint="Not shown to customers.">
          <Grid>
            {text('registration_plate', 'Registration plate *', { required: true, maxLength: 20, placeholder: 'e.g. CC26 VIP' })}
            {text('make', 'Make *', { required: true })}
            {text('model', 'Model *', { required: true, placeholder: 'e.g. S-Class S 350 d' })}
          </Grid>
          <Grid>
            {text('year', 'Year *', { required: true, type: 'number', min: 1990, max: 2100 })}
            {text('colour', 'Colour *', { required: true })}
            {text('vin', 'VIN / chassis number', { maxLength: 30 })}
          </Grid>
          <Grid>
            <Select label="Fuel type" value={f.fuel_type} onChange={(e) => set('fuel_type', e.target.value)}>
              <option value="">Not recorded</option>
              <option value="petrol">Petrol</option>
              <option value="diesel">Diesel</option>
              <option value="hybrid">Hybrid</option>
              <option value="plug_in_hybrid">Plug-in hybrid</option>
              <option value="electric">Electric</option>
            </Select>
            <Select label="Transmission" value={f.transmission} onChange={(e) => set('transmission', e.target.value)}>
              <option value="">Not recorded</option>
              <option value="automatic">Automatic</option>
              <option value="manual">Manual</option>
            </Select>
            <Select label="ULEZ compliant" value={f.ulez_compliant} onChange={(e) => set('ulez_compliant', e.target.value)}>
              <option value="">Not recorded</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </Select>
          </Grid>
          <Grid cols={4}>
            {text('seating_capacity', 'Passenger seats *', { required: true, type: 'number', min: 1, max: 60 })}
            {text('large_luggage_capacity', 'Large cases', { type: 'number', min: 0, max: 30 })}
            {text('cabin_luggage_capacity', 'Cabin bags', { type: 'number', min: 0, max: 30 })}
            {text('odometer_miles', 'Odometer (miles)', { type: 'number', min: 0 })}
          </Grid>
          <Grid>
            <Select label="Operating status" value={f.operating_status} onChange={(e) => set('operating_status', e.target.value)}>
              <option value="active">Active</option>
              <option value="maintenance">In maintenance</option>
              <option value="inactive">Inactive</option>
              <option value="decommissioned">Decommissioned</option>
            </Select>
            <Select label="Ownership" value={f.ownership_type} onChange={(e) => set('ownership_type', e.target.value)}>
              <option value="owned">Owned</option>
              <option value="leased">Leased</option>
              <option value="financed">Financed</option>
            </Select>
          </Grid>
          <Area label="In-car amenities (one per line)" value={f.amenities} onChange={(e) => set('amenities', e.target.value)} />

          <h3 style={{ color: '#D7B65D', fontSize: '0.95rem', margin: '22px 0 10px' }}>MOT, tax and licensing</h3>
          <Grid>
            {date('mot_expiry_date', 'MOT expiry', true)}
            {date('mot_last_test_date', 'Last MOT test')}
            {text('mot_certificate_number', 'MOT certificate number', { maxLength: 50 })}
          </Grid>
          <Grid>
            {date('road_tax_expiry_date', 'Road tax (VED) expiry')}
            {text('phv_licence_number', 'PHV licence number *', { required: true, maxLength: 100 })}
            {date('phv_licence_expiry_date', 'PHV licence expiry', true)}
          </Grid>

          <h3 style={{ color: '#D7B65D', fontSize: '0.95rem', margin: '22px 0 10px' }}>Insurance</h3>
          <Grid>
            {date('insurance_expiry_date', 'Insurance expiry', true)}
            {text('insurance_provider', 'Insurer', { maxLength: 120 })}
            {text('insurance_policy_number', 'Policy number', { maxLength: 80 })}
          </Grid>

          <h3 style={{ color: '#D7B65D', fontSize: '0.95rem', margin: '22px 0 10px' }}>Servicing</h3>
          <Grid>
            {date('last_service_date', 'Last service')}
            {date('next_service_due_date', 'Next service due')}
            {text('next_service_due_miles', 'Next service at (miles)', { type: 'number', min: 0 })}
          </Grid>

          <h3 style={{ color: '#D7B65D', fontSize: '0.95rem', margin: '22px 0 10px' }}>Purchase and finance</h3>
          <Grid cols={4}>
            {date('purchase_date', 'Purchase date')}
            {text('purchase_price', 'Purchase price (£)', { type: 'number', min: 0, step: '0.01' })}
            {text('finance_provider', 'Finance / lease company', { maxLength: 120 })}
            {text('finance_monthly', 'Monthly payment (£)', { type: 'number', min: 0, step: '0.01' })}
          </Grid>
          <Grid cols={4}>{date('finance_end_date', 'Finance / lease end')}</Grid>

          <Area label="Internal notes" maxLength={5000} value={f.notes} onChange={(e) => set('notes', e.target.value)} />

          <div style={{ marginTop: '20px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ minWidth: '260px', flex: '1 1 260px', maxWidth: '420px' }}>
              <Select
                label="Website listing this vehicle belongs to"
                value={listingId}
                onChange={(e) => {
                  setListingId(e.target.value);
                  setEditorKey((k) => k + 1);
                }}
                hint="Several cars can share one listing (e.g. two S-Class cars)."
              >
                <option value="">Not linked to a listing</option>
                {listings.map((l) => (
                  <option key={l.id} value={l.id}>{l.displayName}{l.active ? '' : ' (hidden)'}</option>
                ))}
                <option value="new">+ Create a new listing (Part 2)</option>
              </Select>
            </div>
            <button type="submit" style={{ ...buttonGold, opacity: saving ? 0.6 : 1 }} disabled={saving}>
              {saving ? 'Saving...' : vehicleId ? 'Save vehicle' : 'Add vehicle'}
            </button>
            <button type="button" style={buttonGhost} onClick={() => router.push('/admin/resources')}>Back to fleet</button>
          </div>
        </Section>
      </form>

      <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.4rem', color: '#F3F4F6', margin: '28px 0 6px' }}>Part 2: Website listing</h2>
      {listingId === '' ? (
        <p style={{ color: '#9CA3AF', fontSize: '0.9rem' }}>
          This vehicle is not linked to a website listing, so customers cannot see or book it online. Choose a listing above, or create a new one.
        </p>
      ) : (
        <ListingEditor
          key={`${listingId}-${editorKey}`}
          listingId={listingId}
          onSaved={(l) => {
            if (listingId === 'new') setListingId(l.id);
            setListings((cur) => (cur.some((x) => x.id === l.id) ? cur.map((x) => (x.id === l.id ? l : x)) : [...cur, l]));
          }}
        />
      )}
    </div>
  );
}
