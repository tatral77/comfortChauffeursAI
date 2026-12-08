'use client';

import React, { useEffect, useState } from 'react';
import { getMyOffers, acceptOffer, declineOffer } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ExternalChauffeurOffers() {
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState<string>('');
  const [activeDeclineId, setActiveDeclineId] = useState<string | null>(null);

  const tick = useLiveTick();
  useEffect(() => {
    loadOffers();
  }, [tick]);

  async function loadOffers() {
    try {
      const data = await getMyOffers();
      setOffers(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load offers');
    } finally {
      setLoading(false);
    }
  }

  async function handleAccept(offerId: string) {
    setActionLoading(offerId);
    setError(null);
    setMessage(null);
    try {
      const res = await acceptOffer(offerId);
      setMessage(`Offer accepted successfully! Commitment confirmed: ${res.commitmentStatus}.`);
      await loadOffers();
    } catch (err: any) {
      setError(err.message || 'Failed to accept offer');
    } finally {
      setActionLoading(null);
    }
  }

  async function handleDecline(offerId: string) {
    setActionLoading(offerId);
    setError(null);
    setMessage(null);
    try {
      await declineOffer(offerId, declineReason || 'Provider unavailable');
      setMessage('Offer declined.');
      setActiveDeclineId(null);
      setDeclineReason('');
      await loadOffers();
    } catch (err: any) {
      setError(err.message || 'Failed to decline offer');
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return <LoadingState message="Loading job offers..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Broadcast Job Offers
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Direct assignment offers from Comfort Chauffeurs operations. First valid acceptance reserves the commitment.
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

      {offers.length === 0 ? (
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '40px', textAlign: 'center', color: '#9CA3AF' }}>
          No job offers currently available for your profile. Check back shortly.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {offers.map((offer) => {
            const isPending = offer.status === 'pending';
            const isAccepted = offer.status === 'accepted';
            const isExpired = offer.status === 'expired';
            const isWithdrawn = offer.status === 'withdrawn';

            return (
              <div
                key={offer.id}
                style={{
                  background: '#161C24',
                  border: isAccepted ? '1px solid #10B981' : isPending ? '1px solid #D7B65D' : '1px solid #28313E',
                  borderRadius: '8px',
                  padding: '24px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
                      <span style={{ fontSize: '1.15rem', fontWeight: 700, color: '#FFF' }}>
                        {offer.termsSnapshot?.serviceType?.replace('_', ' ').toUpperCase()}
                      </span>
                      <span
                        style={{
                          background: isAccepted ? '#065F46' : isPending ? '#78350F' : '#374151',
                          color: isAccepted ? '#A7F3D0' : isPending ? '#FDE68A' : '#9CA3AF',
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase'
                        }}
                      >
                        {offer.status}
                      </span>
                    </div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                      Offer Ref #{offer.id.slice(0, 8)} • Expires at: {new Date(offer.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({new Date(offer.expiresAt).toLocaleDateString()})
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#D7B65D' }}>
                      £{(offer.supplierFeePence / 100).toFixed(2)}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Guaranteed Supplier Net Fee</div>
                  </div>
                </div>

                {/* Scope & Movement Details (Customer price strictly omitted) */}
                <div style={{ background: '#0F1318', border: '1px solid #28313E', borderRadius: '6px', padding: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px', marginBottom: '20px' }}>
                  <div>
                    <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Pickup Itinerary</div>
                    <div style={{ color: '#E5E7EB', fontSize: '0.9rem', fontWeight: 600 }}>{offer.termsSnapshot?.pickupAddress}</div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>{new Date(offer.termsSnapshot?.pickupAt).toLocaleString()}</div>
                  </div>

                  <div>
                    <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Destination</div>
                    <div style={{ color: '#E5E7EB', fontSize: '0.9rem', fontWeight: 600 }}>{offer.termsSnapshot?.dropoffAddress}</div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Est. Arrival: {new Date(offer.termsSnapshot?.requestedDropoffAt).toLocaleTimeString()}</div>
                  </div>

                  <div>
                    <div style={{ color: '#6B7280', fontSize: '0.75rem', textTransform: 'uppercase' }}>Capacity & Class</div>
                    <div style={{ color: '#E5E7EB', fontSize: '0.9rem', fontWeight: 600 }}>{offer.termsSnapshot?.vehicleCategory || 'Executive'}</div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>{offer.termsSnapshot?.passengers} Passengers</div>
                  </div>
                </div>

                {/* Actions */}
                {isPending && (
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                    <button
                      onClick={() => handleAccept(offer.id)}
                      disabled={actionLoading === offer.id}
                      style={{
                        background: '#D7B65D',
                        color: '#0A0D12',
                        padding: '10px 24px',
                        borderRadius: '6px',
                        fontWeight: 700,
                        border: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      {actionLoading === offer.id ? 'Securing Winner Lock...' : 'Accept Job Commitment'}
                    </button>

                    {activeDeclineId === offer.id ? (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="Reason for declining..."
                          value={declineReason}
                          onChange={(e) => setDeclineReason(e.target.value)}
                          style={{ padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF', fontSize: '0.85rem' }}
                        />
                        <button
                          onClick={() => handleDecline(offer.id)}
                          style={{ background: '#DC2626', color: '#FFF', border: 'none', padding: '8px 14px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600 }}
                        >
                          Confirm Decline
                        </button>
                        <button
                          onClick={() => setActiveDeclineId(null)}
                          style={{ background: 'transparent', color: '#9CA3AF', border: '1px solid #374151', padding: '8px 12px', borderRadius: '4px', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setActiveDeclineId(offer.id)}
                        style={{
                          background: 'transparent',
                          border: '1px solid #4B5563',
                          color: '#9CA3AF',
                          padding: '10px 18px',
                          borderRadius: '6px',
                          cursor: 'pointer'
                        }}
                      >
                        Decline
                      </button>
                    )}
                  </div>
                )}

                {isAccepted && (
                  <div style={{ color: '#10B981', fontSize: '0.9rem', fontWeight: 600 }}>
                    ✓ You have accepted this commitment. Passenger contact details are available under "Committed Jobs".
                  </div>
                )}
                {isWithdrawn && (
                  <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                    This offer was withdrawn because another partner confirmed acceptance first.
                  </div>
                )}
                {isExpired && (
                  <div style={{ color: '#EF4444', fontSize: '0.85rem' }}>
                    This offer expired before acceptance was confirmed.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
