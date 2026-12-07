'use client';

import { JobChatToggle } from '@/components/JobChat';
import { JobTracking } from '@/components/JobTracking';
import { NoShowFeePanel } from '@/components/NoShowFeePanel';
import React, { useEffect, useState } from 'react';
import { AdminWaitingPanel } from '@/components/WaitingPanels';
import { AdminTripChargesPanel } from '@/components/TripChargesPanels';
import BookingRequestsPanel from '@/components/admin/BookingRequestsPanel';
import AddVehiclePanel from '@/components/AddVehiclePanel';
import StatusTimeline from '@/components/StatusTimeline';
import { getStoredUser as getStoredUserForWaiting } from '@/lib/auth';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Briefcase,
  Plane,
  FileText,
  MessageSquare,
  Send,
  Lock,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Plus
} from 'lucide-react';
import {
  getAdminBooking,
  updateAdminInternalNotes,
  getBookingMessages,
  sendBookingMessage
} from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { bookingKindLabel, isAirportService } from '@/lib/bookingLabels';

export default function AdminBookingDetailPage() {
  const dlg = useDialogs();
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;

  const [booking, setBooking] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Internal notes
  const [internalNotes, setInternalNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);

  // Messaging
  const [newMessage, setNewMessage] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadBooking = async () => {
    try {
      const b = await getAdminBooking(id);
      setBooking(b);
      setInternalNotes(b.internalNotes || '');
      const msgs = await getBookingMessages(b.id);
      setMessages(msgs);
    } catch (err: any) {
      setError(err.message || 'Failed to load booking.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    loadBooking();

    // Live background polling (every 3 seconds) for live communications & notes
    const interval = setInterval(async () => {
      try {
        const b = await getAdminBooking(id);
        if (b) {
          setBooking(b);
          const msgs = await getBookingMessages(b.id);
          setMessages((prev) => {
            if (JSON.stringify(prev) !== JSON.stringify(msgs)) {
              return msgs;
            }
            return prev;
          });
        }
      } catch {
        // Silently ignore background polling errors
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [id]);

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotes(true);
    setNotesSaved(false);
    try {
      await updateAdminInternalNotes(booking.id, internalNotes);
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 3000);
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to save internal notes.', 'error');
    } finally {
      setSavingNotes(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !booking?.id) return;
    setSendingMsg(true);
    try {
      const visibility = isInternalNote ? 'internal' : 'customer';
      const created = await sendBookingMessage(booking.id, newMessage.trim(), visibility);
      setMessages((prev) => [...prev, created]);
      setNewMessage('');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to post message.', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading booking details..." />;
  }

  if (error || !booking) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <div style={{ color: 'var(--color-error)', marginBottom: '16px' }}>{error || 'Booking not found'}</div>
        <Link href="/admin/bookings" className="btn btn-outline">
          &larr; Back to Bookings
        </Link>
      </div>
    );
  }

  const { job } = booking;

  return (
    <div>
      <div style={{ marginBottom: '20px' }}>
        <button
          onClick={() => router.push('/admin/bookings')}
          style={{ background: 'none', border: 'none', color: 'var(--color-gold)', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.88rem' }}
        >
          <ArrowLeft size={16} /> Back to Directory
        </button>
      </div>

      {/* Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF' }}>
              Booking {booking.publicReference}
            </h1>
            <span
              style={{
                fontSize: '0.8rem',
                textTransform: 'uppercase',
                padding: '4px 10px',
                backgroundColor:
                  booking.status === 'confirmed'
                    ? 'rgba(34, 197, 94, 0.15)'
                    : booking.status === 'cancelled'
                    ? 'rgba(239, 68, 68, 0.15)'
                    : 'rgba(215, 182, 93, 0.15)',
                color:
                  booking.status === 'confirmed'
                    ? '#4ADE80'
                    : booking.status === 'cancelled'
                    ? '#F87171'
                    : 'var(--color-gold)',
                border: '1px solid currentColor'
              }}
            >
              {booking.status}
            </span>
            <span style={{ fontSize: '0.8rem', padding: '4px 10px', border: '1px solid var(--color-border)', color: '#E5E7EB' }}>
              {bookingKindLabel(booking.bookingType, job?.serviceType)}
            </span>
          </div>
          <div style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
            Client: <strong>{booking.bookerName}</strong> &bull; {booking.bookerEmail} &bull; {booking.bookerPhone}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <Link
            href={`/admin/quotes?bookingId=${booking.id}`}
            className="btn btn-primary"
            style={{ padding: '10px 20px', fontSize: '0.85rem' }}
          >
            <Plus size={16} />
            <span>Issue Official Quote</span>
          </Link>
        </div>
      </div>

      <BookingRequestsPanel booking={booking} onChanged={loadBooking} />
      {job?.id && <NoShowFeePanel jobId={job.id} onChanged={loadBooking} />}
      {job?.id && <JobTracking jobId={job.id} />}
      {job?.id && <JobChatToggle jobId={job.id} label="Journey chat (customer, chauffeur, dispatch)" />}
      {!['cancelled', 'completed'].includes(booking.status) && <AddVehiclePanel mode="admin" bookingId={booking.id} onChanged={loadBooking} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '28px' }}>
        {/* Left Column: Itinerary & Internal Notes */}
        <div>
          {booking.payment && (() => {
            const p = booking.payment;
            const gbp = (n: number | null) => (n == null ? 'Not priced yet' : `£${(n / 100).toFixed(2)}`);
            const methodLabel: Record<string, string> = { card: 'Pay by card now', link: 'Payment link emailed', cash: 'Cash to the chauffeur', later: 'Pay later', bank_transfer: 'Bank transfer' };
            const paid = p.status === 'paid';
            const part = p.status === 'part_paid';
            const badge = paid ? 'Payment received' : part ? 'Part paid' : p.status === 'refunded' || p.status === 'part_refunded' ? 'Refunded' : 'Payment pending';
            const colour = paid ? '#16A34A' : part ? '#D97706' : '#B45309';
            const row = (k: string, v: string) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase' }}>{k}</span>
                <span style={{ color: '#FFFFFF', fontWeight: 600, textAlign: 'right' }}>{v}</span>
              </div>
            );
            return (
              <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '28px', marginBottom: '28px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
                  <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-gold)', margin: 0 }}>Payment</h2>
                  <span style={{ background: colour, color: '#FFFFFF', fontWeight: 700, fontSize: '0.8rem', padding: '4px 12px', borderRadius: 999 }}>{badge}</span>
                </div>
                <div style={{ display: 'grid', gap: 12, fontSize: '0.92rem' }}>
                  {row('Payment method chosen', p.method ? (paid && p.method === 'card' ? 'Paid by card' : methodLabel[p.method] || p.method) : 'Customer has not chosen yet')}
                  {p.methodChosenAt && row('Chosen on', new Date(p.methodChosenAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}
                  {row('Fare (incl. VAT)', gbp(p.farePence))}
                  {row('Received', gbp(p.paidPence))}
                  {!paid && p.farePence != null && row('Still to pay', gbp(Math.max(0, p.farePence - p.paidPence)))}
                  {p.paidAt && row('Paid on', new Date(p.paidAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}
                  {!paid && p.linkStatus === 'active' && row('Card payment link', `Open until ${new Date(p.linkExpiresAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`)}
                  {!paid && p.linkStatus && p.linkStatus !== 'active' && row('Card payment link', p.linkStatus)}
                </div>
              </div>
            );
          })()}
          {/* Itinerary Details */}
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '28px',
              marginBottom: '28px'
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-gold)', marginBottom: '20px' }}>
              Operational Route & Vehicle
            </h2>

            <div style={{ display: 'grid', gap: '16px', fontSize: '0.92rem' }}>
              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Booking Type
                </div>
                <div style={{ color: '#FFFFFF', fontWeight: 600 }}>{bookingKindLabel(booking.bookingType, job?.serviceType)}</div>
              </div>

              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Requested Fleet Class
                </div>
                <div style={{ color: '#FFFFFF', fontWeight: 600 }}>{job?.vehicleName} ({job?.vehicleCategory})</div>
              </div>

              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Pickup Schedule
                </div>
                <div style={{ color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={16} color="var(--color-gold)" />
                  {new Date(job?.pickupAt).toLocaleString('en-GB', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </div>
              </div>

              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Addresses
                </div>
                <div style={{ color: '#FFFFFF', lineHeight: 1.5 }}>
                  <strong style={{ color: 'var(--color-gold)' }}>Pickup:</strong> {job?.pickupAddress} <br />
                  <strong style={{ color: 'var(--color-gold)' }}>Drop-off:</strong> {job?.dropoffAddress}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '24px' }}>
                <div>
                  <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Passengers
                  </div>
                  <div style={{ color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Users size={16} color="var(--color-gold)" />
                    {job?.passengers}
                  </div>
                </div>

                <div>
                  <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                    Luggage
                  </div>
                  <div style={{ color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Briefcase size={16} color="var(--color-gold)" />
                    {job?.largeSuitcases} large, {job?.cabinBags} cabin
                  </div>
                </div>
              </div>

              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Extras requested
                </div>
                <div style={{ color: '#FFFFFF', lineHeight: 1.6 }}>
                  <div>Child seats: {job?.childSeats ? job.childSeats : 'none'}</div>
                  {isAirportService(job?.serviceType) && (
                    <>
                      {(job?.services || []).length === 0 && <div>Airport services: none requested</div>}
                      {(job?.services || []).map((sv: any) => (
                        <div key={sv.code}>{sv.description || sv.name}: requested{typeof sv.netPence === 'number' ? ` (£${(sv.netPence / 100).toFixed(2)} + VAT £${((sv.vatPence || 0) / 100).toFixed(2)})` : ''}{sv.chargedWhen === 'after_trip' ? ', charged after the journey' : ''}</div>
                      ))}
                    </>
                  )}
                </div>
              </div>

              {job?.airportDetails && (
                <div style={{ borderTop: '1px dashed var(--color-border)', paddingTop: '16px', marginTop: '8px' }}>
                  <div style={{ color: 'var(--color-gold)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.88rem', fontWeight: 600, marginBottom: '8px' }}>
                    <Plane size={16} />
                    Airport Transfer Manifest
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#CCC', lineHeight: 1.6 }}>
                    {job.airportDetails.arrivalAirport && <div>Arrival Airport: {job.airportDetails.arrivalAirport}</div>}
                    {job.airportDetails.departureAirport && <div>Departure Airport: {job.airportDetails.departureAirport}</div>}
                    {job.airportDetails.flightNumber && <div>Flight Number: {job.airportDetails.flightNumber}</div>}
                    {job.airportDetails.airline && <div>Airline: {job.airportDetails.airline}</div>}
                    {job.airportDetails.signboardName && <div>Signboard: "{job.airportDetails.signboardName}"</div>}
                  </div>
                </div>
              )}
            </div>
          </div>

          <StatusTimeline items={booking?.timeline || []} />

          {/* Internal Staff Notes */}
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '28px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Lock size={18} color="var(--color-gold)" />
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: '#FFFFFF' }}>
                Private Operational Notes
              </h2>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
              These notes are strictly internal and visible only to Comfort Chauffeurs staff (operations, finance, management). Customers will NEVER see these notes.
            </p>

            <form onSubmit={handleSaveNotes}>
              <textarea
                rows={4}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Enter internal dispatch notes, chauffeur instructions, or billing verification..."
                style={{
                  width: '100%',
                  padding: '12px',
                  backgroundColor: '#141A1E',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.88rem',
                  marginBottom: '12px'
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {notesSaved && <span style={{ color: '#4ADE80', fontSize: '0.82rem' }}>&check; Notes saved</span>}
                <div style={{ marginLeft: 'auto' }}>
                  <button
                    type="submit"
                    disabled={savingNotes}
                    className="btn btn-primary"
                    style={{ padding: '8px 20px', fontSize: '0.82rem' }}
                  >
                    {savingNotes ? 'Saving...' : 'Update Internal Notes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* Right Column: Quotes & Staff Messaging Thread */}
        <div>
          {/* Quotes Section */}
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '28px',
              marginBottom: '28px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-gold)' }}>
                Quotations ({booking.quotes?.length || 0})
              </h2>
            </div>

            {(!booking.quotes || booking.quotes.length === 0) ? (
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                No quotes generated yet for this booking. Click "Issue Official Quote" above.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '10px' }}>
                {booking.quotes.map((q: any) => (
                  <div
                    key={q.id}
                    style={{
                      border: '1px solid var(--color-border)',
                      padding: '14px 16px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      backgroundColor: 'rgba(255,255,255,0.02)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, color: '#FFFFFF', fontSize: '0.9rem' }}>
                        v{q.version_number} &bull; £{(q.total_pence / 100).toFixed(2)}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                        Status: <strong style={{ color: q.status === 'accepted' ? '#4ADE80' : 'var(--color-gold)' }}>{q.status}</strong>
                      </div>
                    </div>
                    <Link
                      href={`/customer/quotes/${q.id}`}
                      target="_blank"
                      style={{ fontSize: '0.8rem', color: 'var(--color-gold)', textDecoration: 'underline' }}
                    >
                      View Customer Page &rarr;
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Unified Communications Thread */}
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              flexDirection: 'column',
              height: '520px'
            }}
          >
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <MessageSquare size={18} color="var(--color-gold)" />
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.1rem', color: '#FFFFFF' }}>
                  Booking Communications & Notes
                </h2>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.75rem',
                  color: '#10B981',
                  backgroundColor: 'rgba(16, 185, 129, 0.1)',
                  padding: '3px 8px',
                  borderRadius: '12px',
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                  fontWeight: 600
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    backgroundColor: '#10B981',
                    display: 'inline-block'
                  }}
                />
                Live
              </div>
            </div>

            {/* Messages list */}
            <div
              style={{
                flex: 1,
                padding: '16px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              {messages.length === 0 ? (
                <div style={{ margin: 'auto', textAlign: 'center', color: '#888', fontSize: '0.85rem' }}>
                  No messages on file.
                </div>
              ) : (
                messages.map((m) => {
                  const isInternal = m.visibility === 'internal';
                  return (
                    <div
                      key={m.id}
                      style={{
                        padding: '10px 14px',
                        backgroundColor: isInternal ? 'rgba(234, 179, 8, 0.08)' : 'rgba(255,255,255,0.04)',
                        borderLeft: isInternal ? '3px solid #EAB308' : '3px solid var(--color-gold)',
                        fontSize: '0.85rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '0.75rem' }}>
                        <span style={{ fontWeight: 600, color: isInternal ? '#EAB308' : 'var(--color-gold)' }}>
                          {m.senderName} {isInternal && '(INTERNAL NOTE)'}
                        </span>
                        <span style={{ color: '#888' }}>
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div style={{ color: '#FFFFFF', whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>{m.message}</div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Message composer */}
            <form
              onSubmit={handleSendMessage}
              style={{
                padding: '14px',
                borderTop: '1px solid var(--color-border)',
                backgroundColor: '#12171B'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <input
                  type="checkbox"
                  id="internalCheck"
                  checked={isInternalNote}
                  onChange={(e) => setIsInternalNote(e.target.checked)}
                />
                <label htmlFor="internalCheck" style={{ fontSize: '0.78rem', color: isInternalNote ? '#EAB308' : '#AAA', cursor: 'pointer' }}>
                  <strong>Internal Staff Note</strong> (Will NOT be visible to customer)
                </label>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  placeholder={isInternalNote ? 'Record private staff note...' : 'Reply to customer...'}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '10px 12px',
                    backgroundColor: 'rgba(255,255,255,0.04)',
                    border: '1px solid var(--color-border)',
                    color: '#FFF',
                    fontSize: '0.85rem'
                  }}
                />
                <button
                  type="submit"
                  disabled={sendingMsg}
                  className="btn btn-primary"
                  style={{ padding: '0 16px', fontSize: '0.82rem' }}
                >
                  <Send size={15} />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
      {booking && (
        <div style={{ margin: '24px 0 0 0' }}>
          <AdminTripChargesPanel bookingId={booking.id} />
          <AdminWaitingPanel bookingId={booking.id} canRecalculate={!!getStoredUserForWaiting()?.roles?.some((r: string) => r === 'admin' || r === 'finance')} />
        </div>
      )}
    </div>
  );
}
