'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FileText, Plus, Send, CheckCircle2, AlertCircle, Clock, Trash2, Mail, Eye } from 'lucide-react';
import { getAdminQuotes, createDraftQuote, deleteDraftQuote, issueQuote, sendQuoteEmail, getAdminBookings } from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';
import { staffCall } from '@/lib/staffApi';

const BASE_LINE = { lineType: 'base_fare', description: 'Executive Chauffeur Service', unitPriceGbp: 150, quantity: 1 };

export default function AdminQuotesPage() {
  const dlg = useDialogs();
  const searchParams = useSearchParams();
  const preselectedBookingId = searchParams?.get('bookingId');

  const [quotes, setQuotes] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // New Quote Drawer
  const [showDrawer, setShowDrawer] = useState(false);
  const [bookingId, setBookingId] = useState(preselectedBookingId || '');
  const [lines, setLines] = useState<any[]>([BASE_LINE]);
  const [inclusions, setInclusions] = useState('Chauffeur in professional attire\nBottled mineral water & onboard Wi-Fi\nFlight tracking & 60 mins complimentary wait time');
  const [exclusions, setExclusions] = useState('Additional wait time after complimentary allowance (£45/hr)\nUnscheduled route diversions');
  const [terms, setTerms] = useState('Payment terms: Commercial 14-day invoice or corporate card on file.');
  const [submitting, setSubmitting] = useState(false);
  // Airport services offered at the chosen booking's airport, for adding to the quotation with the company's price and ours.
  const [airportSvc, setAirportSvc] = useState<{ airportCode: string | null; services: any[] } | null>(null);
  const saving = useRef(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [qData, bData] = await Promise.all([
        getAdminQuotes(),
        getAdminBookings()
      ]);
      setQuotes(qData);
      setBookings(bData);
      if (preselectedBookingId && !preselectDone.current) { preselectDone.current = true; chooseBooking(preselectedBookingId, bData); }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const preselectDone = useRef(false);
  const tick = useLiveTick();
  useEffect(() => {
    loadData();
    // A link from a booking opens the form once; saving, cancelling or a background refresh must not bring it back.
    if (preselectedBookingId && !preselectDone.current) {
      setBookingId(preselectedBookingId);
      setShowDrawer(true);
    }
  }, [tick]);

  const resetForm = () => {
    setLines([BASE_LINE]);
    setBookingId('');
    setAirportSvc(null);
  };

  // Extras are quoted only when the customer asked for them: parking and meet and greet on airport
  // transfers, and child seats on any booking. Prices are a starting point for staff to adjust.
  const chooseBooking = (id: string, list: any[] = bookings) => {
    setBookingId(id);
    const j = list.find((b: any) => b.id === id)?.job;
    const next: any[] = [BASE_LINE];
    if (j?.airportParking) next.push({ lineType: 'airport_fee', description: 'Airport parking', unitPriceGbp: 25, quantity: 1 });
    if (j?.meetAndGreet) next.push({ lineType: 'airport_fee', description: 'Terminal meet & greet', unitPriceGbp: 25, quantity: 1 });
    if (j?.childSeats > 0) next.push({ lineType: 'other', description: j.childSeats === 1 ? 'Child seat' : 'Child seats', unitPriceGbp: 0, quantity: j.childSeats });
    setLines(next);
    setAirportSvc(null);
    if (id) staffCall('GET', `admin/bookings/${encodeURIComponent(id)}/airport-services`).then((d) => { if (d?.airportCode) setAirportSvc(d); }).catch(() => setAirportSvc(null));
  };

  // An airport service line: the customer's price starts at our usual rate (before VAT); the company's price is entered by staff and stays internal.
  const addAirportService = (code: string) => {
    const svc = airportSvc?.services.find((x) => x.code === code);
    if (!svc) return;
    setLines((prev) => [...prev, {
      lineType: 'airport_service', serviceCode: svc.code, description: `${svc.name}${airportSvc?.airportCode ? ` (${airportSvc.airportCode})` : ''}`,
      unitPriceGbp: svc.suggestedNetPence != null ? (svc.suggestedNetPence / 100).toFixed(2) : '', unitCostGbp: '', supplierName: '', quantity: svc.suggestedQuantity || 1
    }]);
  };

  const lineMargin = (l: any) => ((parseFloat(l.unitPriceGbp) || 0) - (parseFloat(l.unitCostGbp) || 0)) * (parseInt(l.quantity) || 1);

  const handleAddLine = () => {
    setLines([...lines, { lineType: 'custom', description: 'Additional Service Item', unitPriceGbp: 20, quantity: 1 }]);
  };

  const handleRemoveLine = (idx: number) => {
    setLines(lines.filter((_, i) => i !== idx));
  };

  const handleLineChange = (index: number, field: string, value: any) => {
    const updated = [...lines];
    updated[index][field] = value;
    setLines(updated);
  };

  const calculateSubtotal = () => {
    return lines.reduce((acc, l) => acc + (parseFloat(l.unitPriceGbp) || 0) * (parseInt(l.quantity) || 1), 0);
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return; // a second click while the first save is still running
    if (!bookingId) {
      dlg.notify('Please select a booking.', 'error');
      return;
    }
    const missingCost = lines.find((l) => l.lineType === 'airport_service' && (l.unitCostGbp === '' || l.unitCostGbp === undefined || !(parseFloat(l.unitCostGbp) >= 0)));
    if (missingCost) {
      dlg.notify(`Enter the company price for ${missingCost.description} (what the supplier charges us).`, 'error');
      return;
    }
    saving.current = true;
    setSubmitting(true);
    try {
      const formattedLines = lines.map((l) => ({
        lineType: l.lineType,
        description: l.description,
        unitPricePence: Math.round((parseFloat(l.unitPriceGbp) || 0) * 100),
        quantity: parseInt(l.quantity) || 1,
        totalPricePence: Math.round((parseFloat(l.unitPriceGbp) || 0) * (parseInt(l.quantity) || 1) * 100),
        ...(l.lineType === 'airport_service' ? { serviceCode: l.serviceCode, unitCostPence: Math.round((parseFloat(l.unitCostGbp) || 0) * 100), supplierName: (l.supplierName || '').trim() || undefined } : {})
      }));

      await createDraftQuote({
        bookingId,
        currency: 'GBP',
        lines: formattedLines,
        inclusions: inclusions.split('\n').filter((x) => x.trim()),
        exclusions: exclusions.split('\n').filter((x) => x.trim()),
        termsAndConditions: terms
      });

      setShowDrawer(false);
      resetForm();
      await loadData();
      dlg.notify('Draft quotation saved. Issue it to the client from the list when you are ready.', 'success');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to create quote.', 'error');
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  };

  const handleDeleteDraft = async (quoteId: string) => {
    if (!(await dlg.confirm({ title: 'Delete this draft', message: 'The draft quotation is deleted. The client has not seen it.', confirmLabel: 'Delete draft', danger: true }))) return;
    setDeletingId(quoteId);
    try {
      await deleteDraftQuote(quoteId);
      await loadData();
      dlg.notify('Draft removed.', 'success');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to remove the draft.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleIssue = async (quoteId: string) => {
    if (!(await dlg.confirm({ title: 'Issue this quotation', message: 'The client is told by email and can accept it online.', confirmLabel: 'Issue to client' }))) {
      return;
    }
    setIssuingId(quoteId);
    try {
      await issueQuote(quoteId);
      await loadData();
      dlg.notify('Quotation issued and emailed to the customer.', 'success');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to issue quote.', 'error');
    } finally {
      setIssuingId(null);
    }
  };

  const handleSendEmail = async (quoteId: string) => {
    if (!(await dlg.confirm({ title: 'Send the quotation email', message: 'Email this quotation to the client now?', confirmLabel: 'Send email' }))) {
      return;
    }
    setSendingEmailId(quoteId);
    try {
      const res = await sendQuoteEmail(quoteId);
      dlg.notify(res.message || 'Quotation email sent to the customer.', 'success');
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to send quotation email.', 'error');
    } finally {
      setSendingEmailId(null);
    }
  };

  const subtotal = calculateSubtotal();
  const vat = subtotal * 0.2;
  const total = subtotal + vat;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>
            Quotations Desk
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
            Author, version, and dispatch bespoke price quotations to clientele.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowDrawer(true)}
          className="btn btn-primary"
          style={{ padding: '10px 20px', fontSize: '0.85rem' }}
        >
          <Plus size={16} />
          <span>New Quotation</span>
        </button>
      </div>

      {/* Quotes Table */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          overflowX: 'auto'
        }}
      >
        {loading ? (
          <LoadingState message="Loading quotes..." />
        ) : quotes.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>No quotes generated yet.</div>
        ) : (
          <table style={{ width: '100%', minWidth: '980px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Ref</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Client</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Ver.</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Total (GBP)</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Status</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Created</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>
                    {q.publicReference}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#FFFFFF' }}>
                    {q.bookerName} <br />
                    <span style={{ fontSize: '0.78rem', color: '#888' }}>{q.bookerEmail}</span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#CCC' }}>v{q.versionNumber}</td>
                  <td style={{ padding: '12px 16px', color: '#FFF', fontWeight: 600 }}>
                    £{(q.totalPence / 100).toFixed(2)}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        backgroundColor:
                          q.status === 'accepted'
                            ? 'rgba(34, 197, 94, 0.15)'
                            : q.status === 'issued'
                            ? 'rgba(215, 182, 93, 0.15)'
                            : 'rgba(255, 255, 255, 0.05)',
                        color:
                          q.status === 'accepted'
                            ? '#4ADE80'
                            : q.status === 'issued'
                            ? 'var(--color-gold)'
                            : '#CCC',
                        border: '1px solid currentColor'
                      }}
                    >
                      {q.status}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#AAA' }}>
                    {new Date(q.createdAt).toLocaleDateString('en-GB')}
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px', flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
                      {q.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => handleIssue(q.id)}
                          disabled={issuingId === q.id}
                          className="btn btn-primary"
                          style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                        >
                          <Send size={12} />
                          <span>{issuingId === q.id ? 'Issuing...' : 'Issue to Client'}</span>
                        </button>
                      )}
                      {q.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(q.id)}
                          disabled={deletingId === q.id}
                          className="icon-btn icon-btn-danger"
                          title="Delete this draft"
                          aria-label="Delete this draft"
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </button>
                      )}
                      {(q.status === 'issued' || q.status === 'accepted') && (
                        <button
                          type="button"
                          onClick={() => handleSendEmail(q.id)}
                          disabled={sendingEmailId === q.id}
                          className="btn btn-outline"
                          style={{
                            padding: '4px 10px',
                            fontSize: '0.75rem',
                            borderColor: 'var(--color-gold)',
                            color: 'var(--color-gold)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="Send or resend luxury quotation email to customer"
                        >
                          <Mail size={12} />
                          <span>{sendingEmailId === q.id ? 'Sending...' : 'Email Quote'}</span>
                        </button>
                      )}
                      <Link
                        href={`/admin/quotes/${q.id}`}
                        className="icon-btn"
                        title="Preview the quotation as the client sees it"
                        aria-label="Preview quotation"
                      >
                        <Eye size={17} aria-hidden="true" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Quote Drawer / Modal */}
      {showDrawer && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.85)',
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
              maxWidth: '680px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto'
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: '#FFFFFF', marginBottom: '8px' }}>
              Create Versioned Quotation
            </h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '20px' }}>
              Line items, VAT, and inclusions. Creating a draft does not expose it to the customer until issued.
            </p>

            <form onSubmit={handleCreateDraft}>
              {/* Select Booking */}
              <div style={{ marginBottom: '18px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#FFF', marginBottom: '6px' }}>
                  Select Target Reservation *
                </label>
                <select
                  required
                  value={bookingId}
                  onChange={(e) => chooseBooking(e.target.value)}
                  style={{ width: '100%', padding: '10px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.88rem' }}
                >
                  <option value="">-- Choose a booking --</option>
                  {bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.publicReference} - {b.bookerName} ({b.job?.vehicleName})
                    </option>
                  ))}
                </select>
              </div>

              {/* Line Items */}
              <div style={{ marginBottom: '18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label style={{ fontSize: '0.82rem', color: '#FFF' }}>Line Items</label>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    style={{ background: 'none', border: 'none', color: 'var(--color-gold)', fontSize: '0.8rem', cursor: 'pointer' }}
                  >
                    + Add Item
                  </button>
                </div>

                <div style={{ display: 'grid', gap: '8px' }}>
                  {lines.map((line, idx) => (
                    <div key={idx} style={line.lineType === 'airport_service' ? { border: '1px solid var(--color-gold-border)', padding: 8, background: 'rgba(215,182,93,0.04)' } : undefined}>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input
                        type="text"
                        placeholder="Description"
                        value={line.description}
                        onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                        style={{ flex: 3, padding: '8px 10px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.85rem' }}
                      />
                      <input
                        type="number"
                        placeholder="Qty"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => handleLineChange(idx, 'quantity', e.target.value)}
                        style={{ width: '60px', padding: '8px 10px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.85rem' }}
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Price (£)"
                        value={line.unitPriceGbp}
                        onChange={(e) => handleLineChange(idx, 'unitPriceGbp', e.target.value)}
                        style={{ width: '100px', padding: '8px 10px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.85rem' }}
                      />
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer' }}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                    {line.lineType === 'airport_service' && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-gold)', textTransform: 'uppercase' }} title="Internal: never shown to the customer">Company price (£ each)</span>
                        <input
                          type="number" step="0.01" min={0} placeholder="What the supplier charges us" aria-label={`Company price for ${line.description}`}
                          value={line.unitCostGbp}
                          onChange={(e) => handleLineChange(idx, 'unitCostGbp', e.target.value)}
                          style={{ width: 150, padding: '6px 8px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.85rem' }}
                        />
                        <input
                          type="text" placeholder="Supplier (optional)" aria-label={`Supplier for ${line.description}`}
                          value={line.supplierName}
                          onChange={(e) => handleLineChange(idx, 'supplierName', e.target.value)}
                          style={{ flex: 1, minWidth: 120, padding: '6px 8px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.85rem' }}
                        />
                        <span style={{ fontSize: '0.8rem', color: lineMargin(line) < 0 ? '#F87171' : '#4ADE80' }}>Margin £{lineMargin(line).toFixed(2)}</span>
                      </div>
                    )}
                    </div>
                  ))}
                  {airportSvc && airportSvc.services.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                      <label htmlFor="add-airport-service" style={{ fontSize: '0.8rem', color: '#CBD5E1' }}>Airport services at {airportSvc.airportCode}</label>
                      <select
                        id="add-airport-service" value="" onChange={(e) => { if (e.target.value) addAirportService(e.target.value); }}
                        style={{ padding: '8px 10px', backgroundColor: '#141A1E', border: '1px solid var(--color-gold-border)', color: '#FFF', fontSize: '0.85rem' }}
                      >
                        <option value="">+ Add an airport service…</option>
                        {airportSvc.services.map((x) => <option key={x.code} value={x.code} disabled={!!x.problem}>{x.name}{x.problem ? ` (${x.problem})` : ''}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Price Calculation Summary */}
              <div style={{ backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid var(--color-border)', padding: '14px', marginBottom: '18px', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ color: '#888' }}>Subtotal:</span>
                  <span style={{ color: '#FFF' }}>£{subtotal.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ color: '#888' }}>VAT (20%):</span>
                  <span style={{ color: '#FFF' }}>£{vat.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--color-border)', paddingTop: '6px', fontWeight: 600, color: 'var(--color-gold)' }}>
                  <span>Calculated Total:</span>
                  <span>£{total.toFixed(2)}</span>
                </div>
                {lines.some((l) => l.lineType === 'airport_service') && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: '0.8rem', color: '#9AA4B2' }} title="Internal only">
                    <span>Airport services margin (internal, before VAT):</span>
                    <span>£{lines.filter((l) => l.lineType === 'airport_service').reduce((a, l) => a + lineMargin(l), 0).toFixed(2)}</span>
                  </div>
                )}
              </div>

              {/* Inclusions */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#FFF', marginBottom: '4px' }}>
                  Inclusions (one per line)
                </label>
                <textarea
                  rows={2}
                  value={inclusions}
                  onChange={(e) => setInclusions(e.target.value)}
                  style={{ width: '100%', padding: '8px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.82rem' }}
                />
              </div>

              {/* Exclusions */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#FFF', marginBottom: '4px' }}>
                  Exclusions & Disclaimers (one per line)
                </label>
                <textarea
                  rows={2}
                  value={exclusions}
                  onChange={(e) => setExclusions(e.target.value)}
                  style={{ width: '100%', padding: '8px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.82rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowDrawer(false)}
                  className="btn btn-outline"
                  style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary"
                  style={{ padding: '8px 24px', fontSize: '0.85rem' }}
                >
                  {submitting ? 'Creating Draft...' : 'Save Draft Quotation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
