'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { getComprehensiveBooking, issueItineraryQuote } from '@/lib/api';

export default function AdminComprehensiveEventPage() {
  const params = useParams();
  const id = params?.id as string;

  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [actionMsg, setActionMsg] = useState<string>('');

  // Quote Issuance State
  const [showQuoteModal, setShowQuoteModal] = useState<boolean>(false);
  const [quoteItems, setQuoteItems] = useState<any[]>([]);
  const [discountPence, setDiscountPence] = useState<number>(0);
  const [taxPence, setTaxPence] = useState<number>(0);
  const [issuing, setIssuing] = useState<boolean>(false);

  const loadBooking = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await getComprehensiveBooking(id);
      setBooking(data);

      // Pre-fill quote items based on jobs
      if (data.jobs && data.jobs.length > 0) {
        const items = data.jobs.map((j: any) => ({
          jobId: j.id,
          itemType: 'vehicle_service',
          description: `Vehicle #${j.sequence} (Day ${j.dayNumber}): ${j.vehicle?.name} - ${j.pickupAddress} to ${j.dropoffAddress}`,
          quantity: 1,
          unitPricePence: 25000 // £250.00 default placeholder
        }));
        setQuoteItems(items);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to fetch event booking details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      loadBooking();
    }
  }, [id]);

  const handleIssueQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssuing(true);
    setActionMsg('');
    setErrorMsg('');
    try {
      const totalNet = quoteItems.reduce((acc, it) => acc + (it.unitPricePence * it.quantity), 0);
      const itemsWithTotals = quoteItems.map((it) => ({
        ...it,
        totalPricePence: it.unitPricePence * it.quantity
      }));

      await issueItineraryQuote(booking.id, {
        items: itemsWithTotals,
        discountPence,
        taxPence: taxPence || Math.round(totalNet * 0.2), // 20% VAT default
        termsSnapshot: {
          paymentPolicy: 'Deposit 50% on signature, balance 14 days before start.',
          cancellationPolicy: 'Cancellations within 48h subject to 50% vehicle fee.'
        }
      });

      setActionMsg('Quotation revision issued to customer successfully.');
      setShowQuoteModal(false);
      await loadBooking();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to issue quotation.');
    } finally {
      setIssuing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#11161B] text-[#EDEDED] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#D7B65D] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (errorMsg && !booking) {
    return (
      <div className="min-h-screen bg-[#11161B] text-[#EDEDED] p-8">
        <div className="p-4 bg-[#3B151E] border border-[#EF4444] text-[#FCA5A5] rounded-xl text-sm">
          {errorMsg}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#11161B] text-[#EDEDED] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex justify-between items-center bg-[#192026] p-6 rounded-2xl border border-[#27313A]">
          <div>
            <Link href="/admin/dispatch" className="text-xs text-[#D7B65D] hover:underline mb-1 inline-block">
              ← Back to Dispatch
            </Link>
            <h1 className="text-2xl font-serif text-[#D7B65D]">
              {booking.eventDetails?.eventName}
            </h1>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Ref: <strong className="text-white">{booking.reference}</strong> • Organiser: {booking.eventDetails?.organiserName} ({booking.eventDetails?.organiserEmail})
            </p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setShowQuoteModal(true)}
              className="px-4 py-2 bg-[#D7B65D] text-[#11161B] text-xs font-bold rounded-xl hover:bg-[#E5C775] transition-all"
            >
              + Issue Quotation Revision
            </button>
          </div>
        </div>

        {actionMsg && (
          <div className="p-4 bg-[#14261C] border border-[#22C55E] text-[#86EFAC] rounded-xl text-sm">
            ✓ {actionMsg}
          </div>
        )}

        {/* Multi-Vehicle Dispatch Breakdown */}
        <div className="bg-[#192026] p-6 rounded-2xl border border-[#27313A]">
          <h2 className="text-lg font-serif text-[#EDEDED] mb-4">
            Assigned Vehicle Deployments ({booking.jobs?.length})
          </h2>

          <div className="space-y-3">
            {booking.jobs?.map((j: any) => (
              <div key={j.id} className="p-4 bg-[#11161B] rounded-xl border border-[#27313A] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#27313A] text-[#D7B65D] text-xs font-bold">
                      #{j.sequence} Day {j.dayNumber}
                    </span>
                    <span className="text-sm font-semibold">{j.vehicle?.name}</span>
                    <span className="text-xs text-[#A1A1AA]">({j.passengers} pax, {j.largeSuitcases} suitcases)</span>
                    {j.isCancelled && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#3B151E] text-[#F87171] font-bold">
                        CANCELLED
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#A1A1AA] mt-1">
                    {j.pickupAddress} → {j.dropoffAddress} • {new Date(j.pickupAt).toLocaleString('en-GB', { timeZone: 'Europe/London' })}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded bg-[#27313A] text-xs text-[#EDEDED]">
                    {j.assignedStatus.toUpperCase()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Modal: Issue Itinerary Quotation */}
        {showQuoteModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
            <div className="bg-[#192026] max-w-2xl w-full p-6 rounded-2xl border border-[#27313A] shadow-2xl max-h-[90vh] overflow-y-auto">
              <h3 className="text-lg font-serif text-[#EDEDED] mb-2">Issue Itinerary Quotation</h3>
              <p className="text-xs text-[#A1A1AA] mb-4">
                Define the commercial line items, discounts, and VAT for revision #{booking.itineraryVersion + 1}.
              </p>

              <div className="space-y-3 mb-4">
                {quoteItems.map((item, idx) => (
                  <div key={idx} className="p-3 bg-[#11161B] rounded-xl border border-[#27313A] grid grid-cols-12 gap-2 items-center text-xs">
                    <div className="col-span-8">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) => {
                          const copy = [...quoteItems];
                          copy[idx].description = e.target.value;
                          setQuoteItems(copy);
                        }}
                        className="w-full bg-[#192026] border border-[#27313A] rounded p-1.5 text-xs outline-none"
                      />
                    </div>
                    <div className="col-span-4 flex items-center gap-1">
                      <span>£</span>
                      <input
                        type="number"
                        step="1"
                        value={item.unitPricePence / 100}
                        onChange={(e) => {
                          const copy = [...quoteItems];
                          copy[idx].unitPricePence = Math.round(parseFloat(e.target.value || '0') * 100);
                          setQuoteItems(copy);
                        }}
                        className="w-full bg-[#192026] border border-[#27313A] rounded p-1.5 text-xs text-right outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4 text-xs">
                <div>
                  <label className="block text-[#A1A1AA] mb-1">Discount (£)</label>
                  <input
                    type="number"
                    value={discountPence / 100}
                    onChange={(e) => setDiscountPence(Math.round(parseFloat(e.target.value || '0') * 100))}
                    className="w-full bg-[#11161B] border border-[#27313A] rounded-xl p-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[#A1A1AA] mb-1">VAT / Tax (£)</label>
                  <input
                    type="number"
                    value={taxPence / 100}
                    onChange={(e) => setTaxPence(Math.round(parseFloat(e.target.value || '0') * 100))}
                    className="w-full bg-[#11161B] border border-[#27313A] rounded-xl p-2 outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#27313A] pt-4">
                <button
                  type="button"
                  onClick={() => setShowQuoteModal(false)}
                  className="px-4 py-2 border border-[#27313A] text-xs text-[#A1A1AA] rounded-xl hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleIssueQuote}
                  disabled={issuing}
                  className="px-4 py-2 bg-[#D7B65D] text-[#11161B] text-xs font-bold rounded-xl hover:bg-[#E5C775]"
                >
                  {issuing ? 'Issuing...' : 'Issue Revision to Customer'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
