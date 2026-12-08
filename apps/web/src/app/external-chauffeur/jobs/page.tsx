'use client';

import React, { useEffect, useState } from 'react';
import { getExternalJobs } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { ExternalJobActions } from '@/components/ExternalJobActions';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ExternalChauffeurJobs() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tick = useLiveTick();
  useEffect(() => {
    loadJobs();
  }, [tick]);

  async function loadJobs() {
    try {
      const data = await getExternalJobs();
      setJobs(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load external jobs');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading scheduled assignments..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Committed Assignments
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Executive jobs accepted by your organisation with released passenger contact details.
        </p>
      </div>

      {error && (
        <div style={{ background: '#7F1D1D', color: '#FCA5A5', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {jobs.length === 0 ? (
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '40px', textAlign: 'center', color: '#9CA3AF' }}>
          No active or scheduled assignments at this moment.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {jobs.map((job) => (
            <div
              key={job.id}
              style={{
                background: '#161C24',
                border: '1px solid #28313E',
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
                    <span style={{ background: '#065F46', color: '#A7F3D0', padding: '3px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 700 }}>
                      {job.driver ? String(job.rideStatus || 'planned').replace(/_/g, ' ').toUpperCase() : 'WON: CHOOSE YOUR VEHICLE'}
                    </span>
                  </div>
                  <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                    Job ID: {job.id.slice(0, 8)} • Vehicle Class: {job.vehicleName || job.vehicleCategory}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#D7B65D' }}>
                    £{((job.agreedSupplierFeePence || 0) / 100).toFixed(2)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Agreed Supplier Fee</div>
                </div>
              </div>

              {/* Itinerary */}
              <div style={{ background: '#0F1318', border: '1px solid #28313E', borderRadius: '6px', padding: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Pickup Location & Time</div>
                  <div style={{ color: '#FFF', fontSize: '0.95rem', fontWeight: 600 }}>{job.pickupAddress}</div>
                  <div style={{ color: '#D7B65D', fontSize: '0.85rem', marginTop: '2px' }}>{new Date(job.pickupAt).toLocaleString()}</div>
                </div>

                <div>
                  <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Destination</div>
                  <div style={{ color: '#FFF', fontSize: '0.95rem', fontWeight: 600 }}>{job.dropoffAddress}</div>
                  <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: '2px' }}>Est. Arrival: {new Date(job.requestedDropoffAt).toLocaleTimeString()}</div>
                </div>

                <div>
                  <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Passenger Manifest</div>
                  <div style={{ color: '#FFF', fontSize: '0.95rem', fontWeight: 600 }}>
                    {job.passengerDetails?.name || 'Lead Passenger'}
                  </div>
                  <div style={{ color: '#3B82F6', fontSize: '0.85rem', marginTop: '2px' }}>
                    📞 {job.passengerDetails?.phone || 'Confidential'}
                  </div>
                  <div style={{ color: '#9CA3AF', fontSize: '0.8rem', marginTop: '2px' }}>
                    {job.passengers} pax • {job.largeSuitcases} large, {job.cabinBags} cabin bags
                  </div>
                </div>
              </div>
              {job.vehicleRegistration && <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: 10 }}>Driving: {job.vehicleRegistration}</div>}
              <ExternalJobActions job={job} onChanged={loadJobs} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
