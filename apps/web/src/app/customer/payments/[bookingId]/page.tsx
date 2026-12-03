'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CustomerChargesPanel } from '@/components/TripChargesPanels';
import CustomerPayments from '@/components/CustomerPayments';

/**
 * What the customer owes on a booking and how to pay it. The route segment is the booking reference. Paying opens the secure Stripe
 * page (/pay/<token>); nothing here takes card details or marks anything paid. Receipts and refunds are listed underneath.
 */
export default function CustomerPaymentPage() {
  const params = useParams();
  const reference = decodeURIComponent(String(params.bookingId || ''));

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px' }}>
      <p style={{ margin: '0 0 10px' }}><Link href="/customer/bookings" style={{ color: '#8A6A12', fontSize: '0.9rem' }}>&larr; My Bookings</Link></p>
      <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', margin: '0 0 4px', color: '#1B2430' }}>Payment</h1>
      <p style={{ margin: '0 0 18px', color: '#5B6672' }}>Booking <span style={{ fontFamily: 'monospace' }}>{reference}</span>. Card payments are taken on a secure Stripe page.</p>
      <CustomerChargesPanel reference={reference} />
      <CustomerPayments reference={reference} />
    </div>
  );
}
