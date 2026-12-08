'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  FileText,
  Clock,
  AlertTriangle,
  Mail,
  ArrowRight,
  TrendingUp,
  MapPin,
  CheckCircle2
} from 'lucide-react';
import { getAdminDashboard } from '@/lib/api';
import { staffCall } from '@/lib/staffApi';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function AdminDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const dlg = useDialogs();
  const [resetting, setResetting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  // Read after the page loads in the browser: the signed-in user is not known while the page is first built.
  useEffect(() => { setIsAdmin(!!getStoredUser()?.roles?.includes('admin')); }, []);

  const resetData = async () => {
    const ok = await dlg.confirm({
      title: 'Reset all booking and customer data?',
      message: 'This permanently deletes every booking, quotation, invoice, payment record, job, message and enquiry, and every customer account. Staff, chauffeurs, vehicles and settings are kept. It cannot be undone.',
      confirmLabel: 'Continue',
      danger: true
    });
    if (!ok) return;
    const typed = await dlg.prompt({
      title: 'Type to confirm',
      message: 'Type DELETE ALL DATA to delete everything listed above.',
      inputLabel: 'Confirmation',
      placeholder: 'DELETE ALL DATA',
      confirmLabel: 'Delete everything',
      danger: true,
      required: true,
      multiline: false
    });
    if (typed === null) return;
    if (typed.trim() !== 'DELETE ALL DATA') return dlg.notify('Text did not match. Nothing was deleted.', 'error');
    setResetting(true);
    try {
      const r = await staffCall('POST', 'admin/reset-data', { confirm: 'DELETE ALL DATA' });
      dlg.notify(`Deleted ${r.bookings} bookings and ${r.customers} customers.`, 'success');
      setData(await getAdminDashboard());
    } catch (e: any) {
      dlg.notify(e.message || 'Reset failed. Nothing was deleted.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const tick = useLiveTick();
  useEffect(() => {
    getAdminDashboard()
      .then((res) => setData(res))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [tick]);

  if (loading) {
    return <LoadingState message="Loading dashboard metrics..." />;
  }

  const kpis = [
    { label: 'Total Bookings', value: data?.totalBookings ?? 0, icon: Calendar, color: 'var(--color-gold)', href: '/admin/bookings' },
    { label: 'Active Quotes', value: data?.activeQuotes ?? 0, icon: FileText, color: '#60A5FA', href: '/admin/quotes' },
    { label: 'Pending Changes', value: data?.pendingChangeRequests ?? 0, icon: Clock, color: '#F59E0B', href: '/admin/bookings' },
    { label: 'Pending Cancellations', value: data?.pendingCancellations ?? 0, icon: AlertTriangle, color: '#EF4444', href: '/admin/bookings' },
    { label: 'New Enquiries', value: data?.newEnquiries ?? 0, icon: Mail, color: '#34D399', href: '/admin/enquiries' }
  ];

  return (
    <div>
      <div style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
       <div>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '8px' }}>
          Operations Overview
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
          Real-time metrics for booking requests, issued quotations, and operational alerts.
        </p>
       </div>
       {isAdmin && (
         <button type="button" onClick={resetData} disabled={resetting} className="btn btn-outline" style={{ borderColor: '#EF4444', color: '#F87171' }}>
           {resetting ? 'Deleting…' : 'Reset all data'}
         </button>
       )}
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(210px, 100%), 1fr))', gap: '20px', marginBottom: '36px' }}>
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              href={kpi.href}
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                transition: 'border-color 0.2s',
                textDecoration: 'none'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {kpi.label}
                </span>
                <Icon size={18} color={kpi.color} />
              </div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', fontWeight: 600 }}>
                {kpi.value}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Recent Bookings Table */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          padding: '24px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: '#FFFFFF' }}>
            Recent Booking Requests
          </h2>
          <Link href="/admin/bookings" style={{ color: 'var(--color-gold)', fontSize: '0.85rem', textDecoration: 'underline' }}>
            View all bookings &rarr;
          </Link>
        </div>

        {(!data?.recentBookings || data.recentBookings.length === 0) ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#888' }}>No bookings found.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.02)' }}>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Reference</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Booker</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Vehicle</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Pickup Time</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Status</th>
                  <th style={{ padding: '12px 16px', color: 'var(--color-gold)', textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.recentBookings.map((b: any) => (
                  <tr key={b.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>
                      {b.publicReference}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#FFFFFF' }}>
                      {b.bookerName} <br />
                      <span style={{ fontSize: '0.78rem', color: '#888' }}>{b.bookerEmail}</span>
                    </td>
                    <td style={{ padding: '12px 16px', color: '#CCC' }}>
                      {b.vehicleName || 'Executive Chauffeur'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#CCC' }}>
                      {new Date(b.pickupAt || b.createdAt).toLocaleString('en-GB', {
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
                        href={`/admin/bookings/${b.id}`}
                        style={{ color: 'var(--color-gold)', textDecoration: 'underline', fontSize: '0.82rem' }}
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
