'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Clock, MapPin, ArrowRight } from 'lucide-react';
import { getCustomerBookings } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function CustomerBookingsPage() {
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const tick = useLiveTick();
  useEffect(() => {
    getCustomerBookings()
      .then((data) => setBookings(data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [tick]);

  return (
    <div>
      <div style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '8px' }}>
            My Bookings
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem', margin: 0 }}>
            Complete history of all reservations and chauffeur services booked under your account.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/book" className="btn btn-primary" style={{ padding: '10px 20px', fontSize: '0.85rem' }}>Book a chauffeur</Link>
          <Link href="/book/comprehensive" className="btn btn-outline" style={{ padding: '10px 20px', fontSize: '0.85rem' }}>Plan an event or multi-vehicle booking</Link>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading bookings..." />
      ) : bookings.length === 0 ? (
        <div
          style={{
            padding: '48px 24px',
            textAlign: 'center',
            backgroundColor: 'var(--color-surface)',
            border: '1px dashed var(--color-border)'
          }}
        >
          <Calendar size={40} color="var(--color-gold)" style={{ margin: '0 auto 16px' }} />
          <h2 style={{ fontSize: '1.2rem', color: '#FFFFFF', marginBottom: '8px' }}>No bookings on record</h2>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginBottom: '24px' }}>
            Book your next London journey or claim an existing guest reservation from your dashboard.
          </p>
          <Link href="/book" className="btn btn-primary" style={{ padding: '10px 24px' }}>
            Book Chauffeur
          </Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '20px' }}>
          {bookings.map((b) => (
            <div
              key={b.id}
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                padding: '24px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '20px'
              }}
            >
              <div style={{ flex: '1 1 400px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                  <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-gold)', fontWeight: 600 }}>
                    {b.publicReference}
                  </span>
                  {b.bookingType === 'comprehensive' && (
                    <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '3px 8px', color: 'var(--color-gold)', border: '1px solid var(--color-gold-border)' }}>Event booking</span>
                  )}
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

                <div style={{ fontSize: '1rem', color: '#FFFFFF', marginBottom: '12px', fontWeight: 500 }}>
                  {b.job?.vehicleName} &bull; <span style={{ color: 'var(--color-gold)' }}>{b.job?.serviceType?.replace('_', ' ')}</span>
                </div>

                <div style={{ display: 'grid', gap: '8px', fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Clock size={15} color="var(--color-gold)" />
                    <span>
                      Pickup:{' '}
                      {new Date(b.job?.pickupAt || b.createdAt).toLocaleString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                    <MapPin size={15} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>
                      <strong>From:</strong> {b.job?.pickupAddress} <br />
                      <strong>To:</strong> {b.job?.dropoffAddress}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <Link
                  href={b.bookingType === 'comprehensive' ? `/customer/comprehensive/${b.publicReference}` : `/customer/bookings/${b.publicReference}`}
                  className="btn btn-outline"
                  style={{ padding: '10px 22px', fontSize: '0.85rem' }}
                >
                  {b.bookingType === 'comprehensive' ? 'Manage Event Booking' : 'Manage Reservation'} &rarr;
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
