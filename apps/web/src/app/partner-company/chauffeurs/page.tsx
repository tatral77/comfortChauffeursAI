'use client';

import React, { useEffect, useState } from 'react';
import { getCompanyChauffeurs, linkCompanyChauffeur } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function PartnerCompanyChauffeurs() {
  const [chauffeurs, setChauffeurs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [chauffeurId, setChauffeurId] = useState('');
  const [linking, setLinking] = useState(false);

  const tick = useLiveTick();
  useEffect(() => {
    loadChauffeurs();
  }, [tick]);

  async function loadChauffeurs() {
    try {
      const data = await getCompanyChauffeurs();
      setChauffeurs(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load company chauffeurs');
    } finally {
      setLoading(false);
    }
  }

  async function handleLink(e: React.FormEvent) {
    e.preventDefault();
    if (!chauffeurId) return;
    setLinking(true);
    setError(null);
    setMessage(null);
    try {
      await linkCompanyChauffeur(chauffeurId);
      setMessage('Chauffeur linked to company fleet successfully.');
      setChauffeurId('');
      await loadChauffeurs();
    } catch (err: any) {
      setError(err.message || 'Failed to link chauffeur');
    } finally {
      setLinking(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading company chauffeur fleet..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Company Chauffeur Memberships
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Manage your verified professional drivers, TfL private hire licences, and medical check validity.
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

      {/* Link Chauffeur Form */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '12px' }}>
          Link Existing Licensed Chauffeur to Fleet
        </h2>
        <form onSubmit={handleLink} style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Chauffeur UUID / Record Reference..."
            value={chauffeurId}
            onChange={(e) => setChauffeurId(e.target.value)}
            required
            style={{ flex: 1, minWidth: '280px', padding: '10px 14px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
          />
          <button
            type="submit"
            disabled={linking}
            style={{ padding: '10px 24px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
          >
            {linking ? 'Linking...' : 'Add Chauffeur to Fleet'}
          </button>
        </form>
      </div>

      {/* Roster Table */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Active Company Chauffeurs ({chauffeurs.length})
        </h2>

        {chauffeurs.length === 0 ? (
          <p style={{ color: '#9CA3AF', margin: 0 }}>No chauffeurs currently registered under your company membership.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '10px' }}>Name & Callsign</th>
                  <th style={{ padding: '10px' }}>Contact</th>
                  <th style={{ padding: '10px' }}>PHV Licence #</th>
                  <th style={{ padding: '10px' }}>PHV Expiry</th>
                  <th style={{ padding: '10px' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {chauffeurs.map((c) => (
                  <tr key={c.id} style={{ borderBottom: '1px solid #1F2937' }}>
                    <td style={{ padding: '10px', color: '#FFF', fontWeight: 600 }}>
                      {c.full_name} <span style={{ color: '#D7B65D', fontSize: '0.8rem' }}>({c.callsign})</span>
                    </td>
                    <td style={{ padding: '10px', color: '#9CA3AF' }}>
                      {c.phone} • {c.email}
                    </td>
                    <td style={{ padding: '10px', color: '#E5E7EB' }}>{c.phv_driver_licence_number}</td>
                    <td style={{ padding: '10px', color: new Date(c.phv_driver_licence_expiry) <= new Date() ? '#EF4444' : '#10B981' }}>
                      {new Date(c.phv_driver_licence_expiry).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: c.employment_status === 'active' ? '#065F46' : '#7F1D1D',
                          color: '#FFF'
                        }}
                      >
                        {c.employment_status}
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
