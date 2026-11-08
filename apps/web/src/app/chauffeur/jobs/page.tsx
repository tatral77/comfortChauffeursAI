'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getChauffeurJobs } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ChauffeurJobsPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'active' | 'upcoming' | 'completed'>('all');
  const [loading, setLoading] = useState(true);

  const tick = useLiveTick();
  useEffect(() => {
    async function fetchJobs() {
      try {
        const data = await getChauffeurJobs();
        setJobs(data || []);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    fetchJobs();
  }, [tick]);

  const filteredJobs = jobs.filter((j) => {
    if (filter === 'active') {
      return ['acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'in_progress'].includes(j.service_status);
    }
    if (filter === 'upcoming') {
      return j.service_status === 'planned';
    }
    if (filter === 'completed') {
      return ['completed', 'no_show'].includes(j.service_status);
    }
    return true;
  });

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: 0 }}>
            My Assigned Transfers
          </h1>
          <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
            Exclusive chauffeur roster and assigned passenger itineraries
          </p>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: '8px', background: '#161C24', padding: '4px', borderRadius: '8px', border: '1px solid #28313E' }}>
          {(['all', 'active', 'upcoming', 'completed'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                border: 'none',
                fontSize: '0.8rem',
                cursor: 'pointer',
                background: filter === tab ? '#D7B65D' : 'transparent',
                color: filter === tab ? '#0E1217' : '#9CA3AF',
                fontWeight: filter === tab ? 700 : 500,
                textTransform: 'capitalize'
              }}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading your assigned duties..." />
      ) : filteredJobs.length === 0 ? (
        <div style={{ background: '#161C24', border: '1px dashed #374151', borderRadius: '8px', padding: '40px', textAlign: 'center', color: '#9CA3AF' }}>
          No jobs found under the selected filter.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {filteredJobs.map((job) => (
            <div
              key={job.id}
              style={{
                background: '#161C24',
                border: '1px solid #28313E',
                borderRadius: '10px',
                padding: '20px',
                display: 'grid',
                gridTemplateColumns: '1fr auto',
                gap: '20px',
                alignItems: 'center'
              }}
            >
              <div>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#D7B65D', background: '#1F2937', padding: '3px 8px', borderRadius: '4px' }}>
                    {job.booking_reference}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#D1D5DB' }}>
                    {new Date(job.pickup_at).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} at{' '}
                    {new Date(job.pickup_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '4px',
                      background:
                        job.service_status === 'completed'
                          ? '#064E3B'
                          : ['en_route', 'arrived', 'in_progress', 'passenger_onboard'].includes(job.service_status)
                          ? '#1E3A8A'
                          : '#1F2937',
                      color:
                        job.service_status === 'completed'
                          ? '#34D399'
                          : ['en_route', 'arrived', 'in_progress', 'passenger_onboard'].includes(job.service_status)
                          ? '#60A5FA'
                          : '#9CA3AF'
                    }}
                  >
                    {job.service_status.toUpperCase()}
                  </span>
                </div>

                <div style={{ fontSize: '1.05rem', fontWeight: 600, color: '#F3F4F6', marginBottom: '4px' }}>
                  {job.pickup_address} &rarr; {job.dropoff_address}
                </div>

                <div style={{ fontSize: '0.85rem', color: '#9CA3AF', display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '6px' }}>
                  <div>Passenger: <strong style={{ color: '#E5E7EB' }}>{job.passenger_name}</strong> ({job.passengers} pax)</div>
                  <div>Luggage: <strong style={{ color: '#E5E7EB' }}>{job.large_suitcases} large, {job.cabin_bags} cabin</strong></div>
                  <div>Vehicle: <strong style={{ color: '#E5E7EB' }}>{job.vehicle_registration || 'Company Fleet'}</strong> ({job.vehicle_model})</div>
                </div>

                {job.notes && (
                  <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#FBBF24', background: 'rgba(245, 158, 11, 0.08)', padding: '6px 10px', borderRadius: '4px', display: 'inline-block' }}>
                    Client Notes: {job.notes}
                  </div>
                )}
              </div>

              <div>
                <Link
                  href={`/chauffeur/jobs/${job.id}`}
                  style={{
                    background: ['acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'in_progress'].includes(job.service_status) ? '#D7B65D' : '#1F2937',
                    color: ['acknowledged', 'en_route', 'arrived', 'passenger_onboard', 'in_progress'].includes(job.service_status) ? '#0F1318' : '#F3F4F6',
                    padding: '10px 18px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '0.875rem',
                    textDecoration: 'none',
                    display: 'inline-block'
                  }}
                >
                  {job.service_status === 'planned' ? 'Start Service &rarr;' : 'Open Job Workspace &rarr;'}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
