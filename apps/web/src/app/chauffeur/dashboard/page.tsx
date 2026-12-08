'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getChauffeurJobs, getChauffeurAvailability } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ChauffeurDashboardPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [availability, setAvailability] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tick = useLiveTick();
  useEffect(() => {
    async function loadData() {
      try {
        const [jobsData, availData] = await Promise.all([
          getChauffeurJobs(),
          getChauffeurAvailability().catch(() => null)
        ]);
        setJobs(jobsData || []);
        setAvailability(availData);
      } catch (err: any) {
        setError(err.message || 'Failed to load chauffeur dashboard.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [tick]);

  if (loading) {
    return <LoadingState message="Loading your assigned duties..." />;
  }

  const activeJob = jobs.find((j) => ['acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'in_progress'].includes(j.service_status));
  const upcomingJobs = jobs.filter((j) => j.service_status === 'planned');
  const completedJobs = jobs.filter((j) => ['completed', 'no_show'].includes(j.service_status));

  return (
    <div>
      {/* Header Banner */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px' }}>
        <div>
          <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>
            Chauffeur Operations Console
          </h1>
          <p style={{ color: '#9CA3AF', marginTop: '6px' }}>
            London Professional Chauffeur Dispatch & Live Service Execution
          </p>
        </div>
        <div style={{ background: '#1F2937', border: '1px solid #374151', borderRadius: '8px', padding: '10px 18px', textAlign: 'right' }}>
          <div style={{ fontSize: '0.75rem', color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Operations Hotline</div>
          <div style={{ fontSize: '1rem', fontWeight: 700, color: '#D7B65D' }}>+44 20 3617 1118</div>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #EF4444', color: '#FCA5A5', padding: '12px 16px', borderRadius: '8px', marginBottom: '24px' }}>
          {error}
        </div>
      )}

      {/* ACTIVE JOB BANNER (If any) */}
      {activeJob ? (
        <div style={{ background: 'linear-gradient(135deg, #1C2430 0%, #151A22 100%)', border: '2px solid #D7B65D', borderRadius: '12px', padding: '24px', marginBottom: '32px', boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
            <div>
              <span style={{ background: '#D7B65D', color: '#0F1318', fontSize: '0.75rem', fontWeight: 800, padding: '4px 10px', borderRadius: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                CURRENT ACTIVE SERVICE ({activeJob.service_status.replace('_', ' ')})
              </span>
              <h2 style={{ fontSize: '1.4rem', color: '#F3F4F6', margin: '10px 0 4px 0' }}>
                Ref: {activeJob.booking_reference} &bull; {activeJob.service_type.toUpperCase()}
              </h2>
            </div>
            <Link
              href={`/chauffeur/jobs/${activeJob.id}`}
              style={{
                background: '#D7B65D',
                color: '#0E1217',
                padding: '10px 20px',
                borderRadius: '8px',
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-block'
              }}
            >
              Resume Journey Execution &rarr;
            </Link>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '16px', background: 'rgba(0,0,0,0.2)', padding: '16px', borderRadius: '8px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>PICKUP LOCATION & TIME</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>{activeJob.pickup_address}</div>
              <div style={{ fontSize: '0.85rem', color: '#D7B65D' }}>{new Date(activeJob.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} ({new Date(activeJob.pickup_at).toLocaleDateString('en-GB')})</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>DESTINATION</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>{activeJob.dropoff_address}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>PASSENGER CONTACT</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>{activeJob.passenger_name}</div>
              <a href={`tel:${activeJob.passenger_phone}`} style={{ fontSize: '0.85rem', color: '#38BDF8', textDecoration: 'none' }}>{activeJob.passenger_phone}</a>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>ASSIGNED VEHICLE</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>{activeJob.vehicle_registration || 'Company Fleet'}</div>
              <div style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>{activeJob.vehicle_model}</div>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '12px', padding: '24px', marginBottom: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#F3F4F6' }}>No Service Currently In-Flight</h3>
              <p style={{ margin: '4px 0 0 0', color: '#9CA3AF', fontSize: '0.9rem' }}>
                You have {upcomingJobs.length} upcoming scheduled transfer(s). Check vehicle readiness before departure.
              </p>
            </div>
            <Link
              href="/chauffeur/vehicle-checks"
              style={{
                background: '#1F2937',
                border: '1px solid #374151',
                color: '#D1D5DB',
                padding: '8px 16px',
                borderRadius: '6px',
                textDecoration: 'none',
                fontSize: '0.85rem'
              }}
            >
              Start Pre-Service Inspection
            </Link>
          </div>
        </div>
      )}

      {/* KPI Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px', marginBottom: '32px' }}>
        <div style={{ background: '#161C24', border: '1px solid #28313E', padding: '20px', borderRadius: '8px' }}>
          <div style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Assigned Upcoming</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#D7B65D', marginTop: '4px' }}>{upcomingJobs.length}</div>
        </div>
        <div style={{ background: '#161C24', border: '1px solid #28313E', padding: '20px', borderRadius: '8px' }}>
          <div style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Active In-Flight</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#10B981', marginTop: '4px' }}>{activeJob ? 1 : 0}</div>
        </div>
        <div style={{ background: '#161C24', border: '1px solid #28313E', padding: '20px', borderRadius: '8px' }}>
          <div style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Completed Shifts / Jobs</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#9CA3AF', marginTop: '4px' }}>{completedJobs.length}</div>
        </div>
        <div style={{ background: '#161C24', border: '1px solid #28313E', padding: '20px', borderRadius: '8px' }}>
          <div style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Weekly Shift Days</div>
          <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#F3F4F6', marginTop: '4px' }}>{availability?.shifts?.length || 7}</div>
        </div>
      </div>

      {/* UPCOMING JOBS LIST */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.4rem', color: '#F3F4F6', margin: 0 }}>
            Scheduled Assignments
          </h2>
          <Link href="/chauffeur/jobs" style={{ color: '#D7B65D', fontSize: '0.875rem', textDecoration: 'none' }}>
            View All ({jobs.length}) &rarr;
          </Link>
        </div>

        {jobs.length === 0 ? (
          <div style={{ background: '#161C24', border: '1px dashed #374151', borderRadius: '8px', padding: '40px', textAlign: 'center', color: '#9CA3AF' }}>
            No jobs currently assigned to your callsign. Dispatch will allocate transfers in accordance with your shift availability.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {jobs.slice(0, 5).map((job) => (
              <div
                key={job.id}
                style={{
                  background: '#161C24',
                  border: '1px solid #28313E',
                  borderRadius: '8px',
                  padding: '16px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#D7B65D', background: '#1F2937', padding: '2px 8px', borderRadius: '4px' }}>
                      {job.booking_reference}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>
                      {new Date(job.pickup_at).toLocaleDateString('en-GB')} at {new Date(job.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: job.service_status === 'completed' ? '#064E3B' : '#1E293B', color: job.service_status === 'completed' ? '#34D399' : '#94A3B8' }}>
                      {job.service_status.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#F3F4F6' }}>
                    {job.pickup_address} &rarr; {job.dropoff_address}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#9CA3AF', marginTop: '4px' }}>
                    Passenger: {job.passenger_name} ({job.passengers} pax, {job.large_suitcases} bags) &bull; Vehicle: {job.vehicle_registration || 'Fleet'}
                  </div>
                </div>

                <Link
                  href={`/chauffeur/jobs/${job.id}`}
                  style={{
                    background: '#1F2937',
                    border: '1px solid #374151',
                    color: '#F3F4F6',
                    padding: '8px 16px',
                    borderRadius: '6px',
                    fontSize: '0.85rem',
                    textDecoration: 'none'
                  }}
                >
                  View Details &rarr;
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
