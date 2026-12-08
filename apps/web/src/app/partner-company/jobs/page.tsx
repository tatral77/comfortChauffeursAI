'use client';

import React, { useEffect, useState } from 'react';
import {
  getExternalJobs,
  getCompanyChauffeurs,
  getCompanyVehicles,
  allocateCompanyResources,
  substituteCompanyResources
} from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function PartnerCompanyJobs() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [chauffeurs, setChauffeurs] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Allocation Modal State
  const [allocatingJobId, setAllocatingJobId] = useState<string | null>(null);
  const [selectedChauffeurId, setSelectedChauffeurId] = useState<string>('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [allocating, setAllocating] = useState(false);

  // Substitution Modal State
  const [substitutingJobId, setSubstitutingJobId] = useState<string | null>(null);
  const [subChauffeurId, setSubChauffeurId] = useState<string>('');
  const [subVehicleId, setSubVehicleId] = useState<string>('');
  const [subReason, setSubReason] = useState<string>('');
  const [substituting, setSubstituting] = useState(false);

  const tick = useLiveTick();
  useEffect(() => {
    loadData();
  }, [tick]);

  async function loadData() {
    try {
      const [j, c, v] = await Promise.all([
        getExternalJobs().catch(() => []),
        getCompanyChauffeurs().catch(() => []),
        getCompanyVehicles().catch(() => [])
      ]);
      setJobs(j || []);
      setChauffeurs(c || []);
      setVehicles(v || []);
      if (c && c.length > 0) setSelectedChauffeurId(c[0].id);
      if (v && v.length > 0) setSelectedVehicleId(v[0].id);
    } catch (err: any) {
      setError(err.message || 'Failed to load company jobs');
    } finally {
      setLoading(false);
    }
  }

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocatingJobId) return;
    setAllocating(true);
    setError(null);
    setMessage(null);

    try {
      await allocateCompanyResources(allocatingJobId, {
        chauffeurId: selectedChauffeurId,
        vehicleId: selectedVehicleId
      });
      setMessage('Named chauffeur and physical vehicle successfully allocated! Commitment verified.');
      setAllocatingJobId(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to allocate resources');
    } finally {
      setAllocating(false);
    }
  }

  async function handleSubstitute(e: React.FormEvent) {
    e.preventDefault();
    if (!substitutingJobId) return;
    setSubstituting(true);
    setError(null);
    setMessage(null);

    try {
      await substituteCompanyResources(substitutingJobId, {
        newChauffeurId: subChauffeurId,
        newVehicleId: subVehicleId,
        reason: subReason || 'Operational fleet re-routing'
      });
      setMessage('Resource substitution executed and logged to audit history.');
      setSubstitutingJobId(null);
      setSubReason('');
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to substitute resources');
    } finally {
      setSubstituting(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading company assignments..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Company Commitments & Resource Allocations
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Manage your supplier commitments. Jobs in "Awaiting Named Resources" must have compliant chauffeurs and licensed vehicles allocated.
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

      {/* Allocation Modal */}
      {allocatingJobId && (
        <div style={{ background: '#1F2937', border: '1px solid #D7B65D', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '8px' }}>
            Allocate Named Chauffeur & Vehicle for Job #{allocatingJobId.slice(0, 8)}
          </h2>
          <p style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '16px' }}>
            Only compliant fleet resources with active licences, MOT, and insurance through the service date are eligible.
          </p>

          <form onSubmit={handleAllocate} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Select Approved Chauffeur *</label>
              <select
                value={selectedChauffeurId}
                onChange={(e) => setSelectedChauffeurId(e.target.value)}
                required
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              >
                {chauffeurs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.callsign}) • PHV: {c.phv_driver_licence_number}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Select Physical Vehicle *</label>
              <select
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                required
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_plate} — {v.make} {v.model} ({v.colour})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}>
              <button
                type="submit"
                disabled={allocating}
                style={{ padding: '10px 20px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
              >
                {allocating ? 'Verifying Compliance...' : 'Confirm Named Allocation'}
              </button>
              <button
                type="button"
                onClick={() => setAllocatingJobId(null)}
                style={{ padding: '10px 16px', background: 'transparent', color: '#9CA3AF', border: '1px solid #374151', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Substitution Modal */}
      {substitutingJobId && (
        <div style={{ background: '#1F2937', border: '1px solid #3B82F6', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#93C5FD', marginBottom: '8px' }}>
            Resource Substitution for Job #{substitutingJobId.slice(0, 8)}
          </h2>
          <p style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '16px' }}>
            Substitutions preserve operational audit history. Dispatch will be notified of the replacement.
          </p>

          <form onSubmit={handleSubstitute} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Replacement Chauffeur *</label>
              <select
                value={subChauffeurId}
                onChange={(e) => setSubChauffeurId(e.target.value)}
                required
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              >
                <option value="">Select Replacement Chauffeur</option>
                {chauffeurs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.callsign})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Replacement Vehicle *</label>
              <select
                value={subVehicleId}
                onChange={(e) => setSubVehicleId(e.target.value)}
                required
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              >
                <option value="">Select Replacement Vehicle</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_plate} — {v.make} {v.model}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ gridColumn: 'span 2' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Substitution Reason *</label>
              <input
                type="text"
                placeholder="e.g. Flight delay re-routing / mechanical inspection substitution"
                value={subReason}
                onChange={(e) => setSubReason(e.target.value)}
                required
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}>
              <button
                type="submit"
                disabled={substituting}
                style={{ padding: '10px 20px', background: '#3B82F6', color: '#FFF', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
              >
                {substituting ? 'Processing...' : 'Apply Substitution'}
              </button>
              <button
                type="button"
                onClick={() => setSubstitutingJobId(null)}
                style={{ padding: '10px 16px', background: 'transparent', color: '#9CA3AF', border: '1px solid #374151', borderRadius: '4px', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Jobs List */}
      {jobs.length === 0 ? (
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '40px', textAlign: 'center', color: '#9CA3AF' }}>
          No active company commitments found.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {jobs.map((job) => {
            const isAwaiting = job.commitmentStatus === 'awaiting_named_resources';

            return (
              <div
                key={job.id}
                style={{
                  background: '#161C24',
                  border: isAwaiting ? '1px solid #F59E0B' : '1px solid #10B981',
                  borderRadius: '8px',
                  padding: '24px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                      <span style={{ fontSize: '1.2rem', fontWeight: 700, color: '#FFF' }}>
                        {job.serviceType?.replace('_', ' ').toUpperCase()}
                      </span>
                      {isAwaiting ? (
                        <span style={{ background: '#78350F', color: '#FDE68A', padding: '3px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700 }}>
                          AWAITING NAMED RESOURCES
                        </span>
                      ) : (
                        <span style={{ background: '#065F46', color: '#A7F3D0', padding: '3px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700 }}>
                          RESOURCES ALLOCATED
                        </span>
                      )}
                    </div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                      Job #{job.id.slice(0, 8)} • Vehicle Class: {job.vehicleName || job.vehicleCategory}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#D7B65D' }}>
                      £{((job.agreedSupplierFeePence || 0) / 100).toFixed(2)}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Guaranteed Company Fee</div>
                  </div>
                </div>

                {/* Scope */}
                <div style={{ background: '#0F1318', border: '1px solid #28313E', borderRadius: '6px', padding: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '16px', marginBottom: '16px' }}>
                  <div>
                    <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Pickup Location</div>
                    <div style={{ color: '#FFF', fontSize: '0.95rem', fontWeight: 600 }}>{job.pickupAddress}</div>
                    <div style={{ color: '#D7B65D', fontSize: '0.85rem', marginTop: '2px' }}>{new Date(job.pickupAt).toLocaleString()}</div>
                  </div>

                  <div>
                    <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Destination</div>
                    <div style={{ color: '#FFF', fontSize: '0.95rem', fontWeight: 600 }}>{job.dropoffAddress}</div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: '2px' }}>Est. Arrival: {new Date(job.requestedDropoffAt).toLocaleTimeString()}</div>
                  </div>

                  <div>
                    <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Passenger Contact</div>
                    <div style={{ color: '#FFF', fontSize: '0.95rem', fontWeight: 600 }}>
                      {job.passengerDetails?.name || 'Lead Passenger'}
                    </div>
                    <div style={{ color: '#3B82F6', fontSize: '0.85rem', marginTop: '2px' }}>
                      📞 {job.passengerDetails?.phone || 'Confidential'}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: '12px' }}>
                  {isAwaiting ? (
                    <button
                      onClick={() => setAllocatingJobId(job.id)}
                      style={{
                        background: '#F59E0B',
                        color: '#0A0D12',
                        padding: '8px 18px',
                        borderRadius: '4px',
                        fontWeight: 700,
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                    >
                      Assign Chauffeur & Vehicle →
                    </button>
                  ) : (
                    <button
                      onClick={() => setSubstitutingJobId(job.id)}
                      style={{
                        background: 'transparent',
                        border: '1px solid #3B82F6',
                        color: '#93C5FD',
                        padding: '8px 18px',
                        borderRadius: '4px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                    >
                      Substitute Resources
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
