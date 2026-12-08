'use client';

import { JobChatToggle } from '@/components/JobChat';
import { JobTracking } from '@/components/JobTracking';
import React, { useEffect, useState } from 'react';
import CustomerPayments from '@/components/CustomerPayments';
import AddVehiclePanel from '@/components/AddVehiclePanel';
import ReviewPanel from '@/components/ReviewPanel';
import { CustomerWaitingPanel } from '@/components/WaitingPanels';
import { CustomerChargesPanel } from '@/components/TripChargesPanels';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Briefcase,
  Plane,
  AlertCircle,
  CheckCircle2,
  Send,
  MessageSquare,
  FileText,
  XCircle,
  Edit3
} from 'lucide-react';
import {
  getCustomerBooking,
  getBookingMessages,
  sendBookingMessage,
  submitChangeRequest,
  submitCancellationRequest
} from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

export default function BookingDetailPage() {
  const dlg = useDialogs();
  const params = useParams();
  const reference = params?.reference as string;

  const [booking, setBooking] = useState<any>(null);
  const [chargesKey, setChargesKey] = useState(0);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Messaging state
  const [newMessage, setNewMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Change request modal
  const [showChangeModal, setShowChangeModal] = useState(false);
  const [changeType, setChangeType] = useState('time_change');
  const [changeDetails, setChangeDetails] = useState('');
  const [changeSubmitting, setChangeSubmitting] = useState(false);
  const [changeSuccess, setChangeSuccess] = useState<string | null>(null);

  // Cancellation modal
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelSuccess, setCancelSuccess] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const bData = await getCustomerBooking(reference);
      setBooking(bData);
      if (bData?.id) {
        const msgs = await getBookingMessages(bData.id);
        setMessages(msgs);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load booking details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!reference) return;
    loadData();

    // Live background polling (every 3 seconds) for live communications & notes
    const interval = setInterval(async () => {
      try {
        const bData = await getCustomerBooking(reference);
        if (bData) {
          setBooking(bData);
          if (bData.id) {
            const msgs = await getBookingMessages(bData.id);
            setMessages((prev) => {
              if (JSON.stringify(prev) !== JSON.stringify(msgs)) {
                return msgs;
              }
              return prev;
            });
          }
        }
      } catch {
        // Silently ignore background polling errors
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [reference]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !booking?.id) return;
    setSendingMsg(true);
    try {
      const created = await sendBookingMessage(booking.id, newMessage.trim());
      setMessages((prev) => [...prev, created]);
      setNewMessage('');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to send message.', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSendChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeDetails.trim() || !booking?.id) return;
    setChangeSubmitting(true);
    try {
      await submitChangeRequest(booking.id, changeType, changeDetails.trim());
      setChangeSuccess('Your change request has been submitted to Operations for review.');
      setChangeDetails('');
      await loadData();
      setTimeout(() => setShowChangeModal(false), 2000);
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to submit change request.', 'error');
    } finally {
      setChangeSubmitting(false);
    }
  };

  const handleSendCancellationRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelReason.trim() || !booking?.id) return;
    setCancelSubmitting(true);
    try {
      await submitCancellationRequest(booking.id, cancelReason.trim());
      setCancelSuccess('Your cancellation request has been submitted to Operations.');
      setCancelReason('');
      await loadData();
      setTimeout(() => setShowCancelModal(false), 2000);
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to submit cancellation request.', 'error');
    } finally {
      setCancelSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading reservation details..." />;
  }

  if (error || !booking) {
    return (
      <div style={{ padding: '40px', textAlign: 'center' }}>
        <div style={{ color: 'var(--color-error)', marginBottom: '16px' }}>{error || 'Booking not found'}</div>
        <Link href="/customer/bookings" className="btn btn-outline">
          &larr; Back to Bookings
        </Link>
      </div>
    );
  }

  const { job } = booking;

  return (
    <div>
      <div style={{ marginBottom: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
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
          </div>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            Submitted on {new Date(booking.submittedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>

        {booking.status !== 'cancelled' && (
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              type="button"
              onClick={() => {
                setShowChangeModal(true);
                setChangeSuccess(null);
              }}
              className="btn btn-outline"
              style={{ padding: '10px 18px', fontSize: '0.85rem' }}
            >
              <Edit3 size={15} />
              <span>Request Change</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCancelModal(true);
                setCancelSuccess(null);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: 'transparent',
                border: '1px solid #EF4444',
                color: '#F87171',
                padding: '10px 18px',
                fontSize: '0.85rem',
                cursor: 'pointer'
              }}
            >
              <XCircle size={15} />
              <span>Cancel Journey</span>
            </button>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: '28px' }}>
        {/* Left Column: Itinerary Details & Quotes */}
        <div>
          {/* Itinerary Card */}
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '28px',
              marginBottom: '28px'
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-gold)', marginBottom: '20px' }}>
              Confirmed Itinerary
            </h2>

            <div style={{ display: 'grid', gap: '16px', fontSize: '0.92rem' }}>
              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Vehicle Class
                </div>
                <div style={{ color: '#FFFFFF', fontWeight: 600 }}>{job?.vehicleName || 'Executive Chauffeur Vehicle'}</div>
              </div>

              <div data-testid="your-chauffeur">
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Your Chauffeur
                </div>
                {booking.chauffeurName ? (
                  <div style={{ color: '#FFFFFF', lineHeight: 1.6 }}>
                    <div style={{ fontWeight: 600 }}>{booking.chauffeurName}</div>
                    {booking.vehicleDescription && <div>{booking.vehicleDescription}</div>}
                    {booking.vehicleReg && <div>Registration: <strong>{booking.vehicleReg}</strong></div>}
                    {booking.chauffeurPhone && (
                      <div>
                        Phone: <a href={`tel:${String(booking.chauffeurPhone).replace(/[^+\d]/g, '')}`} style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>{booking.chauffeurPhone}</a>
                      </div>
                    )}
                    {job?.id && <JobTracking jobId={job.id} />}
                    {job?.id && <JobChatToggle jobId={job.id} label="Message your chauffeur" />}
                  </div>
                ) : (
                  <div style={{ color: 'var(--color-text-muted)' }}>
                    We will confirm your chauffeur, vehicle and registration here and by email as soon as your chauffeur has accepted the journey.
                  </div>
                )}
              </div>

              <div>
                <div style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Pickup Date & Time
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
                  Route
                </div>
                <div style={{ color: '#FFFFFF', lineHeight: 1.5 }}>
                  <strong style={{ color: 'var(--color-gold)' }}>From:</strong> {job?.pickupAddress} <br />
                  <strong style={{ color: 'var(--color-gold)' }}>To:</strong> {job?.dropoffAddress}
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

              {job?.airportDetails && (
                <div style={{ borderTop: '1px dashed var(--color-border)', paddingTop: '16px', marginTop: '8px' }}>
                  <div style={{ color: 'var(--color-gold)', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.88rem', fontWeight: 600, marginBottom: '8px' }}>
                    <Plane size={16} />
                    Airport Transfer Details
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#CCC', lineHeight: 1.6 }}>
                    {job.airportDetails.arrivalAirport && <div>Arrival Airport: {job.airportDetails.arrivalAirport}</div>}
                    {job.airportDetails.departureAirport && <div>Departure Airport: {job.airportDetails.departureAirport}</div>}
                    {job.airportDetails.flightNumber && <div>Flight Number: {job.airportDetails.flightNumber}</div>}
                    {job.airportDetails.signboardName && <div>Signboard: "{job.airportDetails.signboardName}"</div>}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quotations Card */}
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '28px'
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-gold)', marginBottom: '16px' }}>
              Official Quotations
            </h2>

            {(!booking.quotes || booking.quotes.length === 0) ? (
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.88rem' }}>
                Your quotation is being prepared by our concierge operations desk. You will receive an email once issued.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '12px' }}>
                {booking.quotes.map((q: any) => (
                  <div
                    key={q.id}
                    style={{
                      border: '1px solid var(--color-border)',
                      padding: '16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: 'rgba(255,255,255,0.02)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, color: '#FFFFFF', fontSize: '0.95rem' }}>
                        Quote Version {q.version_number} &bull; <span style={{ color: 'var(--color-gold)' }}>£{(q.total_pence / 100).toFixed(2)}</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                        Status: <span style={{ textTransform: 'capitalize', color: q.status === 'accepted' ? '#4ADE80' : '#FFF' }}>{q.status}</span>
                      </div>
                    </div>

                    <Link
                      href={`/customer/quotes/${q.id}`}
                      className="btn btn-primary"
                      style={{ padding: '8px 16px', fontSize: '0.8rem' }}
                    >
                      {q.status === 'issued' ? 'Review & Accept' : 'View Quote'}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Concierge Messaging */}
        <div>
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              flexDirection: 'column',
              height: '620px'
            }}
          >
            <div
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <MessageSquare size={18} color="var(--color-gold)" />
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: '#FFFFFF' }}>
                  Concierge Messaging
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

            {/* Message Thread */}
            <div
              style={{
                flex: 1,
                padding: '20px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}
            >
              {messages.length === 0 ? (
                <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '0.88rem' }}>
                  No messages yet. Send a message to communicate special instructions or preferences directly to our desk.
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: '12px 16px',
                      backgroundColor: 'rgba(255,255,255,0.04)',
                      borderLeft: '3px solid var(--color-gold)',
                      fontSize: '0.88rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                      <strong style={{ color: 'var(--color-gold)' }}>{m.senderName}</strong>
                      <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div style={{ color: '#FFFFFF', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{m.message}</div>
                  </div>
                ))
              )}
            </div>

            {/* Message Input */}
            <form
              onSubmit={handleSendMessage}
              style={{
                padding: '16px 20px',
                borderTop: '1px solid var(--color-border)',
                display: 'flex',
                gap: '10px'
              }}
            >
              <input
                type="text"
                placeholder="Type your message to concierge..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                style={{
                  flex: 1,
                  padding: '12px 14px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.88rem'
                }}
              />
              <button
                type="submit"
                disabled={sendingMsg}
                className="btn btn-primary"
                style={{ padding: '0 20px', fontSize: '0.85rem' }}
              >
                <Send size={16} />
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Change Request Modal */}
      {showChangeModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 999
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-gold)',
              padding: '32px',
              maxWidth: '500px',
              width: '100%'
            }}
          >
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: '#FFFFFF', marginBottom: '12px' }}>
              Request Journey Modification
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '20px' }}>
              Your existing itinerary remains in effect until Operations reviews and confirms your request.
            </p>

            {changeSuccess && (
              <div style={{ color: '#4ADE80', backgroundColor: 'rgba(34, 197, 94, 0.1)', padding: '10px', marginBottom: '16px', fontSize: '0.85rem' }}>
                {changeSuccess}
              </div>
            )}

            <form onSubmit={handleSendChangeRequest}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', color: '#FFF', marginBottom: '6px' }}>
                  Modification Type
                </label>
                <select
                  value={changeType}
                  onChange={(e) => setChangeType(e.target.value)}
                  style={{ width: '100%', padding: '10px', backgroundColor: '#181E24', border: '1px solid var(--color-border)', color: '#FFF' }}
                >
                  <option value="time_change">Pickup Time Modification</option>
                  <option value="location_change">Address / Route Modification</option>
                  <option value="vehicle_change">Vehicle Upgrade / Change</option>
                  <option value="luggage_passengers">Passengers or Luggage Update</option>
                  <option value="flight_change">Flight Details Update</option>
                </select>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', color: '#FFF', marginBottom: '6px' }}>
                  Details of Request
                </label>
                <textarea
                  required
                  rows={4}
                  value={changeDetails}
                  onChange={(e) => setChangeDetails(e.target.value)}
                  placeholder="Please specify requested changes (e.g. adjust pickup time to 14:30 due to flight delay)..."
                  style={{ width: '100%', padding: '10px', backgroundColor: '#181E24', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowChangeModal(false)}
                  className="btn btn-outline"
                  style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changeSubmitting}
                  className="btn btn-primary"
                  style={{ padding: '8px 20px', fontSize: '0.85rem' }}
                >
                  {changeSubmitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancellation Modal */}
      {showCancelModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 999
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              border: '1px solid #EF4444',
              padding: '32px',
              maxWidth: '500px',
              width: '100%'
            }}
          >
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: '#F87171', marginBottom: '12px' }}>
              Request Booking Cancellation
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '20px' }}>
              Please state your reason for cancellation. Per commercial terms, cancellations within 24 hours of dispatch may be subject to cancellation charges.
            </p>

            {cancelSuccess && (
              <div style={{ color: '#4ADE80', backgroundColor: 'rgba(34, 197, 94, 0.1)', padding: '10px', marginBottom: '16px', fontSize: '0.85rem' }}>
                {cancelSuccess}
              </div>
            )}

            <form onSubmit={handleSendCancellationRequest}>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', color: '#FFF', marginBottom: '6px' }}>
                  Reason for Cancellation
                </label>
                <textarea
                  required
                  rows={4}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Please describe why this journey is being cancelled..."
                  style={{ width: '100%', padding: '10px', backgroundColor: '#181E24', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="btn btn-outline"
                  style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Keep Booking
                </button>
                <button
                  type="submit"
                  disabled={cancelSubmitting}
                  style={{ backgroundColor: '#EF4444', color: '#FFF', border: 'none', padding: '8px 20px', fontSize: '0.85rem', cursor: 'pointer' }}
                >
                  {cancelSubmitting ? 'Submitting...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {(booking?.vehicles || []).length > 1 && (
        <section aria-label="Vehicles on this booking" style={{ marginTop: '24px' }}>
          <h3 style={{ margin: '0 0 8px 0' }}>Vehicles on this booking</h3>
          <ul style={{ margin: 0, paddingLeft: '18px' }}>
            {booking.vehicles.map((v: any) => (
              <li key={v.jobId}>{v.vehicleName}: {v.passengers} passenger{v.passengers === 1 ? '' : 's'}, {v.largeSuitcases} large and {v.cabinBags} cabin bag{v.cabinBags === 1 ? '' : 's'}{v.childSeats ? `, ${v.childSeats} child seat${v.childSeats === 1 ? '' : 's'}` : ''}</li>
            ))}
          </ul>
        </section>
      )}
      {reference && !['cancelled', 'completed'].includes(String(booking?.status)) && <AddVehiclePanel mode="customer" reference={reference} onChanged={() => { loadData(); setChargesKey((k) => k + 1); }} />}
      {reference && <CustomerChargesPanel reference={reference} refreshKey={chargesKey} />}
      {reference && <CustomerWaitingPanel reference={reference} />}
      {reference && <CustomerPayments reference={reference} />}
      {reference && <ReviewPanel reference={reference} />}
    </div>
  );
}
