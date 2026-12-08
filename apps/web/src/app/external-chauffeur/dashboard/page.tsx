'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getMyOffers, getExternalJobs, getMyEarnings, getMyComplianceDocuments } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import OnboardingChecklist from '@/components/OnboardingChecklist';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ExternalChauffeurDashboard() {
  const [offers, setOffers] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [earnings, setEarnings] = useState<any>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const tick = useLiveTick();
  useEffect(() => {
    async function load() {
      try {
        const [o, j, e, d] = await Promise.all([
          getMyOffers().catch(() => []),
          getExternalJobs().catch(() => []),
          getMyEarnings().catch(() => null),
          getMyComplianceDocuments().catch(() => [])
        ]);
        setOffers(o || []);
        setJobs(j || []);
        setEarnings(e);
        setDocs(d || []);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [tick]);

  if (loading) {
    return <LoadingState message="Loading dashboard overview..." />;
  }

  const pendingOffers = offers.filter((o) => o.status === 'pending');
  const activeJobs = jobs.filter((j) => j.commitmentStatus === 'resources_allocated');
  const pendingDocs = docs.filter((d) => d.status === 'quarantined' || d.status === 'pending_review');

  return (
    <div>
      <OnboardingChecklist />
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Chauffeur Partner Workspace
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Manage your executive job offers, scheduled assignments, and compliance credentials.
        </p>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '20px', marginBottom: '36px' }}>
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Available Offers</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: pendingOffers.length > 0 ? '#D7B65D' : '#FFF' }}>
            {pendingOffers.length}
          </div>
          <Link href="/external-chauffeur/offers" style={{ color: '#D7B65D', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            View Offers →
          </Link>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Active Assignments</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: '#3B82F6' }}>
            {activeJobs.length}
          </div>
          <Link href="/external-chauffeur/jobs" style={{ color: '#3B82F6', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            Manage Jobs →
          </Link>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Approved Earnings</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: '#10B981' }}>
            £{((earnings?.summary?.approved_pence || 0) / 100).toFixed(2)}
          </div>
          <Link href="/external-chauffeur/earnings" style={{ color: '#10B981', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            Earnings Details →
          </Link>
        </div>

        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '20px' }}>
          <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '6px' }}>Pending Audit Docs</div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: pendingDocs.length > 0 ? '#F59E0B' : '#9CA3AF' }}>
            {pendingDocs.length}
          </div>
          <Link href="/external-chauffeur/documents" style={{ color: '#F59E0B', fontSize: '0.8rem', textDecoration: 'none', display: 'inline-block', marginTop: '8px' }}>
            View Documents →
          </Link>
        </div>
      </div>

      {/* Available Job Offers Preview */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.3rem', color: '#D7B65D', margin: 0 }}>
            Recent Broadcast Offers
          </h2>
          <Link href="/external-chauffeur/offers" style={{ color: '#9CA3AF', fontSize: '0.85rem', textDecoration: 'none' }}>
            See All Offers
          </Link>
        </div>

        {pendingOffers.length === 0 ? (
          <p style={{ color: '#9CA3AF', fontSize: '0.95rem', margin: 0 }}>No pending offers at this moment. You will be notified when dispatch broadcasts relevant assignments.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {pendingOffers.slice(0, 3).map((offer) => (
              <div key={offer.id} style={{ background: '#0F1318', border: '1px solid #28313E', borderRadius: '6px', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ fontWeight: 600, color: '#FFF', fontSize: '1rem', marginBottom: '4px' }}>
                    {offer.termsSnapshot?.serviceType?.replace('_', ' ').toUpperCase()} • {offer.termsSnapshot?.vehicleCategory || 'Executive'}
                  </div>
                  <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                    From: {offer.termsSnapshot?.pickupAddress} → To: {offer.termsSnapshot?.dropoffAddress}
                  </div>
                  <div style={{ color: '#6B7280', fontSize: '0.8rem', marginTop: '4px' }}>
                    Pickup: {new Date(offer.termsSnapshot?.pickupAt).toLocaleString()}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: '#D7B65D', fontSize: '1.3rem', fontWeight: 700 }}>
                    £{(offer.supplierFeePence / 100).toFixed(2)}
                  </div>
                  <div style={{ color: '#9CA3AF', fontSize: '0.75rem' }}>Agreed Supplier Fee</div>
                  <Link
                    href="/external-chauffeur/offers"
                    style={{ display: 'inline-block', marginTop: '8px', background: '#D7B65D', color: '#0A0D12', padding: '6px 14px', borderRadius: '4px', fontSize: '0.85rem', fontWeight: 700, textDecoration: 'none' }}
                  >
                    Review Offer
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
