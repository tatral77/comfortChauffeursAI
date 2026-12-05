'use client';

import React, { useEffect, useState } from 'react';
import {
  submitChauffeurVehicleCheck,
  submitChauffeurDefect,
  getChauffeurVehicles
} from '../../../lib/api';

export default function ChauffeurVehicleChecksPage() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Inspection Checklist State
  const [exteriorClean, setExteriorClean] = useState(true);
  const [interiorClean, setInteriorClean] = useState(true);
  const [fuelBatteryOk, setFuelBatteryOk] = useState(true);
  const [tiresOk, setTiresOk] = useState(true);
  const [fluidsOk, setFluidsOk] = useState(true);
  const [amenitiesStocked, setAmenitiesStocked] = useState(true);
  const [firstAidKit, setFirstAidKit] = useState(true);
  const [odometer, setOdometer] = useState('');
  const [checkNotes, setCheckNotes] = useState('');

  // Defect Report State
  const [defectSeverity, setDefectSeverity] = useState<'minor' | 'major' | 'critical'>('minor');
  const [defectDesc, setDefectDesc] = useState('');
  const [defectVehicle, setDefectVehicle] = useState('');

  useEffect(() => {
    async function loadVehicles() {
      try {
        const data = await getChauffeurVehicles();
        setVehicles(data || []);
        if (data && data.length > 0) {
          setSelectedVehicle(data[0].id);
          setDefectVehicle(data[0].id);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadVehicles();
  }, []);

  async function handleCheckSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await submitChauffeurVehicleCheck({
        vehicle_id: selectedVehicle,
        exterior_clean: exteriorClean,
        interior_clean: interiorClean,
        fuel_battery_ok: fuelBatteryOk,
        tires_condition_ok: tiresOk,
        fluids_ok: fluidsOk,
        amenities_stocked: amenitiesStocked,
        first_aid_kit_present: firstAidKit,
        odometer_reading: odometer ? parseInt(odometer, 10) : undefined,
        notes: checkNotes || undefined
      });
      setMessage({ type: 'success', text: 'Pre-service vehicle checklist submitted successfully.' });
      setCheckNotes('');
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to submit checklist.' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDefectSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    try {
      await submitChauffeurDefect({
        vehicle_id: defectVehicle,
        severity: defectSeverity,
        description: defectDesc
      });
      setMessage({
        type: 'success',
        text: `Defect reported (${defectSeverity.toUpperCase()}). ${defectSeverity === 'critical' ? 'Vehicle placed in maintenance & dispatch alerted.' : 'Logged for operations review.'}`
      });
      setDefectDesc('');
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to report defect.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: 0 }}>
          Vehicle Checks & Defect Reporting
        </h1>
        <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
          Mandatory London Private Hire Vehicle (PHV) daily safety and comfort inspection
        </p>
      </div>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '24px',
            background: message.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
            border: `1px solid ${message.type === 'success' ? '#10B981' : '#EF4444'}`,
            color: message.type === 'success' ? '#6EE7B7' : '#FCA5A5'
          }}
        >
          {message.text}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        {/* Inspection Form */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
          <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            Pre-Service Inspection Checklist
          </h2>

          <form onSubmit={handleCheckSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>Select Vehicle</label>
              <select
                value={selectedVehicle}
                onChange={(e) => setSelectedVehicle(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '6px' }}
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_plate} — {v.make} {v.model} ({v.operating_status})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: '#1F2937', padding: '16px', borderRadius: '8px' }}>
              {[
                { label: 'Exterior Valeting & Bodywork Clean', val: exteriorClean, set: setExteriorClean },
                { label: 'Interior Leather & Carpets Clean', val: interiorClean, set: setInteriorClean },
                { label: 'Fuel / Battery Level (>75% Ready)', val: fuelBatteryOk, set: setFuelBatteryOk },
                { label: 'Tires Condition & Pressure OK', val: tiresOk, set: setTiresOk },
                { label: 'Windscreen Washer Fluid & Oils OK', val: fluidsOk, set: setFluidsOk },
                { label: 'Chilled Water & Device Chargers Stocked', val: amenitiesStocked, set: setAmenitiesStocked },
                { label: 'First Aid Kit & Warning Triangle Present', val: firstAidKit, set: setFirstAidKit },
              ].map((item, idx) => (
                <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.85rem', color: '#E5E7EB' }}>
                  <input
                    type="checkbox"
                    checked={item.val}
                    onChange={(e) => item.set(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#D7B65D' }}
                  />
                  {item.label}
                </label>
              ))}
            </div>

            <div>
              <label style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>Odometer Reading (Miles)</label>
              <input
                type="number"
                placeholder="e.g. 14250"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '6px' }}
              />
            </div>

            <div>
              <label style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>Observations / Notes</label>
              <textarea
                rows={2}
                placeholder="Any minor notes regarding vehicle condition..."
                value={checkNotes}
                onChange={(e) => setCheckNotes(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '6px' }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                background: '#D7B65D',
                color: '#0F1318',
                padding: '12px',
                borderRadius: '8px',
                fontWeight: 700,
                border: 'none',
                cursor: submitting ? 'not-allowed' : 'pointer',
                marginTop: '8px'
              }}
            >
              {submitting ? 'Submitting...' : 'Sign Off & Submit Inspection'}
            </button>
          </form>
        </div>

        {/* Defect Reporting Form */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
          <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            Report Vehicle Defect
          </h2>

          <form onSubmit={handleDefectSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>Vehicle</label>
              <select
                value={defectVehicle}
                onChange={(e) => setDefectVehicle(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '6px' }}
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_plate} — {v.make} {v.model}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>Defect Severity</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginTop: '6px' }}>
                {(['minor', 'major', 'critical'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setDefectSeverity(sev)}
                    style={{
                      padding: '10px',
                      borderRadius: '6px',
                      border: 'none',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: defectSeverity === sev ? (sev === 'critical' ? '#EF4444' : sev === 'major' ? '#F59E0B' : '#3B82F6') : '#1F2937',
                      color: defectSeverity === sev ? '#FFFFFF' : '#9CA3AF',
                      textTransform: 'uppercase'
                    }}
                  >
                    {sev}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF', marginTop: '6px' }}>
                {defectSeverity === 'critical'
                  ? 'CRITICAL: Vehicle is immediately placed in maintenance and cannot be assigned to transfers.'
                  : defectSeverity === 'major'
                  ? 'MAJOR: Operations review scheduled. Vehicle may require workshop attention.'
                  : 'MINOR: Cosmetic or non-urgent item recorded for scheduled servicing.'}
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>Defect Description</label>
              <textarea
                rows={4}
                required
                placeholder="Describe the issue in detail (e.g. rear passenger window actuator failing, puncture warning on driver side tire)..."
                value={defectDesc}
                onChange={(e) => setDefectDesc(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '6px' }}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{
                background: defectSeverity === 'critical' ? '#EF4444' : '#1F2937',
                border: '1px solid #4B5563',
                color: '#FFFFFF',
                padding: '12px',
                borderRadius: '8px',
                fontWeight: 700,
                cursor: submitting ? 'not-allowed' : 'pointer',
                marginTop: '8px'
              }}
            >
              {submitting ? 'Submitting...' : 'File Defect Report'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
