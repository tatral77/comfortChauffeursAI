'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getMyOffers, getExternalJobs, getCompanyChauffeurs, getCompanyVehicles } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function PartnerCompanyDashboard() {
  const [offers, setOffers] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [chauffeurs, setChauffeurs] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const tick = useLiveTick();
  useEffect(() => {
    async function load() {
      try {
        const [o, j, c, v] = await Promise.all([
          getMyOffers().catch(() => []),
          getExternalJobs().catch(() => []),
          getCompanyChauffeurs().catch(() => []),
          getCompanyVehicles().catch(() => [])
        ]);
        setOffers(o || []);
        setJobs(j || []);
        setChauffeurs(c || []);
        setVehicles(v || []);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [tick]);

  if (loading) {
    return <LoadingState message="Loading company fleet workspace..." />;
  }

  const pendingOffers = offers.filter((o) => o.status === 'pending');
  const awaitingAllocationJobs = jobs.filter((j) => j.commitmentStatus === 'awaiting_named_resources');
  const allocatedJobs = jobs.filter((j) => j.commitmentStatus === 'resources_allocated');

  return (
    <div>
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Company Fleet Coordinator Portal
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Manage your fleet commitments, assign approved chauffeurs and executive vehicles, and process settlement claims.
        </p>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '20px', marginBottom: '36px' }}>
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Broadcast Offers</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: pendingOffers.length > 0 ? '#D7B65D' : '#FFF' }}>
            {pendingOffers.length}
          </div>
          <Link href="/partner-company/offers" style={{ color: '#D7B65D', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            Review Offers →
          </Link>
        </div>

        <div style={{ background: '#161C24', border: awaitingAllocationJobs.length > 0 ? '1px solid #F59E0B' : '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Awaiting Named Allocation</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: awaitingAllocationJobs.length > 0 ? '#F59E0B' : '#FFF' }}>
            {awaitingAllocationJobs.length}
          </div>
          <Link href="/partner-company/jobs" style={{ color: '#F59E0B', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            Allocate Resources →
          </Link>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Approved Chauffeur Fleet</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: '#3B82F6' }}>
            {chauffeurs.length}
          </div>
          <Link href="/partner-company/chauffeurs" style={{ color: '#3B82F6', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            Manage Chauffeurs →
          </Link>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Approved Physical Fleet</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: '#10B981' }}>
            {vehicles.length}
          </div>
          <Link href="/partner-company/vehicles" style={{ color: '#10B981', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            Manage Vehicles →
          </Link>
        </div>
      </div>

      {/* Awaiting Allocation Notice */}
      {awaitingAllocationJobs.length > 0 && (
        <div style={{ background: '#78350F', border: '1px solid #F59E0B', borderRadius: '8px', padding: '20px', marginBottom: '32px' }}>
          <div style={{ fontWeight: 700, color: '#FDE68A', fontSize: '1.05rem', marginBottom: '6px' }}>
            Action Required: {awaitingAllocationJobs.length} Accepted Commitments Awaiting Named Resources
          </div>
          <p style={{ color: '#FEF3C7', margin: '0 0 14px 0', fontSize: '0.9rem' }}>
            Under Comfort Chauffeurs compliance rules, your accepted commitments require named compliant chauffeurs and licensed vehicles before service cutoff.
          </p>
          <Link
            href="/partner-company/jobs"
            style={{ display: 'inline-block', background: '#F59E0B', color: '#0A0D12', padding: '8px 18px', borderRadius: '4px', fontWeight: 700, textDecoration: 'none', fontSize: '0.85rem' }}
          >
            Assign Chauffeurs & Vehicles Now →
          </Link>
        </div>
      )}
    </div>
  );
}
