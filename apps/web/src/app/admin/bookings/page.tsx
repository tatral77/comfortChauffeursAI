'use client';

import { bookingKindLabel } from '@/lib/bookingLabels';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Search, Filter, Clock, MapPin, Eye } from 'lucide-react';
import { getAdminBookings } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function AdminBookingsListPage() {
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  // The list loads 100 bookings at a time (the server sorts newest first); "Show more" asks for the next 100.
  const PAGE_SIZE = 100;
  const [pages, setPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const fetchBookings = async () => {
    if (!bookings.length) setLoading(true);
    try {
      const want = pages * PAGE_SIZE;
      const data = await getAdminBookings(statusFilter || undefined, search || undefined, want + 1);
      setHasMore(data.length > want);
      setBookings(data.slice(0, want));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const tick = useLiveTick();
  useEffect(() => {
    fetchBookings();
  }, [statusFilter, tick, pages]);

  useEffect(() => {
    setPages(1);
  }, [statusFilter]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (pages !== 1) setPages(1);
    else fetchBookings();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>
            Bookings Directory
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
            Manage passenger reservations, vehicle dispatch, internal notes, and changes.
          </p>
        </div>

        {/* Search & Filters */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <Link href="/admin/bookings/new" className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.85rem' }}>
            + New booking
          </Link>
          <form onSubmit={handleSearch} style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              placeholder="Search reference, name, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                padding: '8px 14px',
                backgroundColor: 'rgba(255,255,255,0.04)',
                border: '1px solid var(--color-border)',
                color: '#FFF',
                fontSize: '0.85rem',
                minWidth: '240px'
              }}
            />
            <button type="submit" className="btn btn-outline" style={{ padding: '8px 14px' }}>
              <Search size={15} />
            </button>
          </form>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              backgroundColor: '#12171B',
              border: '1px solid var(--color-border)',
              color: '#FFF',
              fontSize: '0.85rem'
            }}
          >
            <option value="">All Statuses</option>
            <option value="requested">Requested</option>
            <option value="confirmed">Confirmed</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          overflowX: 'auto'
        }}
      >
        {loading ? (
          <LoadingState message="Loading bookings..." />
        ) : bookings.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>No bookings matching your criteria.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Ref</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Booker</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Booking Type</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Vehicle</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Route</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Pickup Time</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Status</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)', textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>
                    {b.publicReference}
                    {b.bookingType === 'comprehensive' && <div style={{ fontSize: '0.68rem', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 2 }}>Event booking</div>}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#FFF' }}>
                    {b.bookerName} <br />
                    <span style={{ fontSize: '0.78rem', color: '#888' }}>{b.bookerEmail}</span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>{bookingKindLabel(b.bookingType, b.job?.serviceType)}</td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>
                    {b.job?.vehicleName}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#BBB', maxWidth: '240px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {b.job?.pickupAddress} &rarr; {b.job?.dropoffAddress}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>
                    {new Date(b.job?.pickupAt || b.createdAt).toLocaleString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        padding: '2px 8px',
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
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    <Link
                      href={b.bookingType === 'comprehensive' ? `/admin/comprehensive/${b.id}` : `/admin/bookings/${b.id}`}
                      className="btn btn-outline"
                      style={{ padding: '6px 14px', fontSize: '0.78rem' }}
                    >
                      Manage &rarr;
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && hasMore && (
          <div style={{ textAlign: 'center', padding: 16 }}>
            <button type="button" className="btn btn-outline" onClick={() => setPages((p) => Math.min(p + 1, 9))}>
              Show more bookings
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
