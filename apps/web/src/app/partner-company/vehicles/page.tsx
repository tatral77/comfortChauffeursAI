'use client';

import React, { useEffect, useState } from 'react';
import { getCompanyVehicles, linkCompanyVehicle } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function PartnerCompanyVehicles() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState('');
  const [linking, setLinking] = useState(false);

  const tick = useLiveTick();
  useEffect(() => {
    loadVehicles();
  }, [tick]);

  async function loadVehicles() {
    try {
      const data = await getCompanyVehicles();
      setVehicles(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load company vehicles');
    } finally {
      setLoading(false);
    }
  }

  async function handleLink(e: React.FormEvent) {
    e.preventDefault();
    if (!vehicleId) return;
    setLinking(true);
    setError(null);
    setMessage(null);
    try {
      await linkCompanyVehicle(vehicleId);
      setMessage('Vehicle added to company fleet successfully.');
      setVehicleId('');
      await loadVehicles();
    } catch (err: any) {
      setError(err.message || 'Failed to link vehicle');
    } finally {
      setLinking(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading company physical fleet..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Company Fleet Vehicles
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Manage your executive vehicles, TfL PHV vehicle inspection certificates, MOTs, and hire & reward policies.
        </p>
      </div>

      {message && (
        <div style={{ background: '#064E3B', color: '#A7F3D0', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {message}
        </div>
      )}
      {error && (
        <div style={{ background: '#7F1D1D', color: '#FCA5A5', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {/* Link Vehicle Form */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '12px' }}>
          Register Physical Vehicle to Fleet
        </h2>
        <form onSubmit={handleLink} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Vehicle registration plate, for example AB12 CDE"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            required
            style={{ flex: 1, minWidth: '280px', padding: '10px 14px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
          />
          <button
            type="submit"
            disabled={linking}
            style={{ padding: '10px 24px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
          >
            {linking ? 'Registering...' : 'Add Vehicle to Fleet'}
          </button>
        </form>
      </div>

      {/* Vehicles Table */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Registered Physical Vehicles ({vehicles.length})
        </h2>

        {vehicles.length === 0 ? (
          <p style={{ color: '#9CA3AF', margin: 0 }}>No physical vehicles registered under your company fleet yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '10px' }}>Registration Plate</th>
                  <th style={{ padding: '10px' }}>Make & Model</th>
                  <th style={{ padding: '10px' }}>Capacity</th>
                  <th style={{ padding: '10px' }}>MOT Expiry</th>
                  <th style={{ padding: '10px' }}>PHV Licence Expiry</th>
                  <th style={{ padding: '10px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id} style={{ borderBottom: '1px solid #1F2937' }}>
                    <td style={{ padding: '10px', color: '#D7B65D', fontWeight: 700 }}>{v.registration_plate}</td>
                    <td style={{ padding: '10px', color: '#FFF' }}>
                      {v.year} {v.make} {v.model} ({v.colour})
                    </td>
                    <td style={{ padding: '10px', color: '#9CA3AF' }}>
                      {v.seating_capacity} Seats • {v.large_luggage_capacity}L / {v.cabin_luggage_capacity}C
                    </td>
                    <td style={{ padding: '10px', color: new Date(v.mot_expiry_date) <= new Date() ? '#EF4444' : '#10B981' }}>
                      {new Date(v.mot_expiry_date).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '10px', color: new Date(v.phv_licence_expiry_date) <= new Date() ? '#EF4444' : '#10B981' }}>
                      {new Date(v.phv_licence_expiry_date).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: v.operating_status === 'active' ? '#065F46' : '#7F1D1D',
                          color: '#FFF'
                        }}
                      >
                        {v.operating_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
