'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, KeyRound, ArrowRight, CheckCircle2, AlertCircle, Clock, MapPin, Car } from 'lucide-react';
import { getCustomerBookings, claimBooking, requestClaimToken } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function CustomerDashboardPage() {
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [claimRef, setClaimRef] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [claimStatus, setClaimStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);
  const [requestTokenLoading, setRequestTokenLoading] = useState(false);

  const fetchBookings = async () => {
    try {
      const data = await getCustomerBookings();
      setBookings(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const tick = useLiveTick();
  useEffect(() => {
    fetchBookings();
  }, [tick]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimRef.trim() || !claimCode.trim()) return;
    setClaimLoading(true);
    setClaimStatus(null);

    try {
      const res = await claimBooking(claimRef.trim(), claimCode.trim());
      setClaimStatus({ success: true, message: res.message || 'Booking claimed successfully!' });
      setClaimRef('');
      setClaimCode('');
      await fetchBookings();
    } catch (err: any) {
      setClaimStatus({ success: false, message: err.message || 'Failed to claim booking.' });
    } finally {
      setClaimLoading(false);
    }
  };

  const handleRequestToken = async () => {
    if (!claimRef.trim()) {
      setClaimStatus({ success: false, message: 'Please enter the Booking Reference first.' });
      return;
    }
    setRequestTokenLoading(true);
    setClaimStatus(null);
    try {
      const res = await requestClaimToken(claimRef.trim());
      setClaimStatus({ success: true, message: res.message || 'Verification token sent to booking email.' });
    } catch (err: any) {
      setClaimStatus({ success: false, message: err.message || 'Failed to request token.' });
    } finally {
      setRequestTokenLoading(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '8px' }}>
          My Chauffeur Itinerary
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
          Overview of your confirmed journeys, bespoke quotations, and vehicle assignments.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '24px', marginBottom: '36px' }}>
        {/* Claim Reservation Card */}
        <div
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-gold-border)',
            padding: '24px',
            position: 'relative'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <KeyRound size={20} color="var(--color-gold)" />
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: '#FFFFFF' }}>
              Claim a Guest Booking
            </h2>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
            Booked without an account? Enter your booking reference and 6-digit verification code sent to your email to link it to your profile.
          </p>

          {claimStatus && (
            <div
              style={{
                backgroundColor: claimStatus.success ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                border: `1px solid ${claimStatus.success ? '#22C55E' : 'var(--color-error)'}`,
                padding: '10px 14px',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: claimStatus.success ? '#86EFAC' : '#FCA5A5',
                fontSize: '0.82rem'
              }}
            >
              {claimStatus.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{claimStatus.message}</span>
            </div>
          )}

          <form onSubmit={handleClaim}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '10px', marginBottom: '12px' }}>
              <input
                type="text"
                placeholder="Ref (e.g. CC-BK-2026...)"
                value={claimRef}
                onChange={(e) => setClaimRef(e.target.value)}
                style={{
                  padding: '10px 12px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.85rem',
                  minWidth: 0,
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              />
              <input
                type="text"
                placeholder="6-Digit Token"
                maxLength={6}
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
                style={{
                  padding: '10px 12px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.85rem',
                  letterSpacing: '0.1em',
                  fontWeight: 600,
                  minWidth: 0,
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="submit"
                disabled={claimLoading}
                className="btn btn-primary"
                style={{ flex: 1, padding: '10px', fontSize: '0.82rem', justifyContent: 'center' }}
              >
                {claimLoading ? 'Verifying...' : 'Claim Booking'}
              </button>
              <button
                type="button"
                onClick={handleRequestToken}
                disabled={requestTokenLoading}
                className="btn btn-outline"
                style={{ padding: '10px 14px', fontSize: '0.8rem' }}
              >
                {requestTokenLoading ? 'Sending...' : 'Request Code'}
              </button>
            </div>
          </form>
        </div>

        {/* Quick Booking CTA */}
        <div
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <Car size={20} color="var(--color-gold)" />
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: '#FFFFFF' }}>
                Schedule a New Journey
              </h2>
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
              Reserve London airport transfers, private aviation meet & greet, or bespoke daily chauffeur service with our executive fleet.
            </p>
          </div>
          <div style={{ marginTop: '20px' }}>
            <Link href="/book" className="btn btn-primary" style={{ padding: '10px 20px', fontSize: '0.85rem' }}>
              <span>Book Luxury Vehicle</span>
              <ArrowRight size={16} />
            </Link>
            <Link href="/book/comprehensive" className="btn btn-outline" style={{ padding: '10px 20px', fontSize: '0.85rem', marginLeft: '10px' }}>
              <span>Plan an event booking</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Bookings Section */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: '#FFFFFF' }}>
            Your Active Bookings ({bookings.length})
          </h2>
          <Link href="/customer/bookings" style={{ color: 'var(--color-gold)', fontSize: '0.88rem', textDecoration: 'underline' }}>
            View all bookings
          </Link>
        </div>

        {loading ? (
          <LoadingState message="Loading bookings..." />
        ) : bookings.length === 0 ? (
          <div
            style={{
              padding: '40px 24px',
              textAlign: 'center',
              backgroundColor: 'var(--color-surface)',
              border: '1px dashed var(--color-border)'
            }}
          >
            <Calendar size={36} color="var(--color-gold)" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: '1.1rem', color: '#FFFFFF', marginBottom: '8px' }}>No reservations associated with this account yet</div>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.88rem', marginBottom: '20px' }}>
              You can make a new reservation or claim an existing booking reference above.
            </p>
            <Link href="/book" className="btn btn-primary" style={{ padding: '10px 24px', fontSize: '0.85rem' }}>
              Book Your First Journey
            </Link>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '16px' }}>
            {bookings.slice(0, 5).map((b) => (
              <div
                key={b.id}
                style={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  padding: '20px 24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '16px'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                    <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: 'var(--color-gold)', fontWeight: 600 }}>
                      {b.publicReference}
                    </span>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        textTransform: 'uppercase',
                        padding: '3px 8px',
                        backgroundColor:
                          b.status === 'confirmed'
                            ? 'rgba(34, 197, 94, 0.15)'
                            : b.status === 'cancelled'
                            ? 'rgba(239, 68, 68, 0.15)'
                            : 'rgba(215, 182, 93, 0.15)',
                        color:
                          b.status === 'confirmed'
                            ? '#4ADE80'
                            : b.status === 'cancelled'
                            ? '#F87171'
                            : 'var(--color-gold)',
                        border: '1px solid currentColor'
                      }}
                    >
                      {b.status}
                    </span>
                  </div>

                  <div style={{ fontSize: '0.9rem', color: '#FFFFFF', marginBottom: '6px' }}>
                    {b.job?.vehicleName || 'Luxury Vehicle'}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={14} color="var(--color-gold)" />
                      {new Date(b.job?.pickupAt || b.createdAt).toLocaleString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={14} color="var(--color-gold)" />
                      {b.job?.pickupAddress} &rarr; {b.job?.dropoffAddress}
                    </span>
                  </div>
                </div>

                <Link
                  href={`/customer/bookings/${b.publicReference}`}
                  className="btn btn-outline"
                  style={{ padding: '8px 18px', fontSize: '0.82rem' }}
                >
                  View Details & Messages
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
