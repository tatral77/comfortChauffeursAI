'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  getComprehensiveBooking,
  acceptItineraryRevision,
  submitPartialCancellation,
  submitVariationRequest
} from '@/lib/api';

export default function ComprehensiveCustomerBookingPage() {
  const params = useParams();
  const reference = params?.reference as string;

  const [booking, setBooking] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [actionMsg, setActionMsg] = useState<string>('');

  // Partial Cancellation Modal State
  const [showCancelModal, setShowCancelModal] = useState<boolean>(false);
  const [selectedJobIdsToCancel, setSelectedJobIdsToCancel] = useState<string[]>([]);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [cancelling, setCancelling] = useState<boolean>(false);

  // Variation Modal State
  const [showVariationModal, setShowVariationModal] = useState<boolean>(false);
  const [variationReason, setVariationReason] = useState<string>('');
  const [variationDiffNotes, setVariationDiffNotes] = useState<string>('');
  const [submittingVariation, setSubmittingVariation] = useState<boolean>(false);

  const loadBooking = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await getComprehensiveBooking(reference);
      setBooking(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to fetch comprehensive booking details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (reference) {
      loadBooking();
    }
  }, [reference]);

  // Accept Latest Revision
  const handleAcceptRevision = async (revNumber: number) => {
    setActionMsg('');
    setErrorMsg('');
    try {
      await acceptItineraryRevision(booking.id, revNumber);
      setActionMsg(`Itinerary revision #${revNumber} accepted successfully. Status is now Confirmed.`);
      await loadBooking();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to accept itinerary revision.');
    }
  };

  // Submit Partial Cancellation
  const handlePartialCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedJobIdsToCancel.length === 0) {
      alert('Please select at least one job to cancel.');
      return;
    }
    setCancelling(true);
    setActionMsg('');
    setErrorMsg('');
    try {
      const res = await submitPartialCancellation(booking.id, {
        cancelledJobIds: selectedJobIdsToCancel,
        reason: cancelReason || 'Customer requested partial cancellation of specified vehicles'
      });
      setActionMsg(`Partial cancellation processed. Parent status is now: ${res.parentStatus}`);
      setShowCancelModal(false);
      setSelectedJobIdsToCancel([]);
      setCancelReason('');
      await loadBooking();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to process partial cancellation.');
    } finally {
      setCancelling(false);
    }
  };

  // Submit Variation Request
  const handleVariationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingVariation(true);
    setActionMsg('');
    setErrorMsg('');
    try {
      const activeRev = booking.revisions?.find((r: any) => r.status === 'issued' || r.status === 'accepted') || booking.revisions?.[0];
      if (!activeRev) throw new Error('No active itinerary revision found.');

      await submitVariationRequest(booking.id, {
        baseRevisionId: activeRev.id,
        customerReason: variationReason,
        diffSummary: { notes: variationDiffNotes }
      });
      setActionMsg('Variation request submitted for dispatch review.');
      setShowVariationModal(false);
      setVariationReason('');
      setVariationDiffNotes('');
      await loadBooking();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to submit variation request.');
    } finally {
      setSubmittingVariation(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#11161B] text-[#EDEDED] flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-2 border-[#D7B65D] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-[#A1A1AA]">Loading event itinerary...</p>
        </div>
      </div>
    );
  }

  if (errorMsg && !booking) {
    return (
      <div className="min-h-screen bg-[#11161B] text-[#EDEDED] p-8 flex items-center justify-center">
        <div className="max-w-md bg-[#192026] p-6 rounded-2xl border border-[#EF4444] text-center">
          <h2 className="text-lg font-bold text-[#F87171] mb-2">Error Loading Itinerary</h2>
          <p className="text-xs text-[#A1A1AA] mb-4">{errorMsg}</p>
          <Link href="/book/comprehensive" className="text-xs text-[#D7B65D] underline">
            Return to Multi-Vehicle Booking
          </Link>
        </div>
      </div>
    );
  }

  const latestRevision = booking?.revisions?.[0];

  return (
    <div className="min-h-screen bg-[#11161B] text-[#EDEDED] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#192026] p-6 rounded-2xl border border-[#27313A]">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-serif text-[#D7B65D]">
                {booking.eventDetails?.eventName || 'Comprehensive Event Itinerary'}
              </h1>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                booking.status === 'confirmed'
                  ? 'bg-[#14261C] text-[#4ADE80] border border-[#22C55E]'
                  : booking.status === 'partially_cancelled'
                  ? 'bg-[#3B151E] text-[#F87171] border border-[#EF4444]'
                  : 'bg-[#27313A] text-[#D7B65D] border border-[#D7B65D]/30'
              }`}>
                {booking.status.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-[#A1A1AA] mt-1">
              Ref: <strong className="text-[#EDEDED]">{booking.reference}</strong> • Itinerary Revision v{booking.itineraryVersion}
            </p>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setShowVariationModal(true)}
              className="px-3 py-1.5 text-xs border border-[#27313A] text-[#EDEDED] hover:bg-[#27313A] rounded-xl transition-all"
            >
              Request Variation
            </button>
            <button
              onClick={() => setShowCancelModal(true)}
              className="px-3 py-1.5 text-xs border border-[#3B151E] text-[#F87171] hover:bg-[#3B151E] rounded-xl transition-all"
            >
              Cancel Specific Vehicles
            </button>
          </div>
        </div>

        {actionMsg && (
          <div className="p-4 bg-[#14261C] border border-[#22C55E] text-[#86EFAC] rounded-xl text-sm">
            ✓ {actionMsg}
          </div>
        )}

        {/* Event Details Card */}
        <div className="bg-[#192026] p-6 rounded-2xl border border-[#27313A] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-[#A1A1AA] block uppercase text-[10px]">Date Range</span>
            <span className="font-semibold">{booking.eventDetails?.startDate} to {booking.eventDetails?.endDate}</span>
          </div>
          <div>
            <span className="text-[#A1A1AA] block uppercase text-[10px]">Organiser</span>
            <span className="font-semibold">{booking.eventDetails?.organiserName}</span>
          </div>
          <div>
            <span className="text-[#A1A1AA] block uppercase text-[10px]">Planning Total</span>
            <span className="font-semibold">{booking.eventDetails?.planningPassengerTotal} Guests</span>
          </div>
          <div>
            <span className="text-[#A1A1AA] block uppercase text-[10px]">Total Vehicles</span>
            <span className="font-semibold">{booking.jobs?.length} Vehicles</span>
          </div>
        </div>

        {/* Quotation & Revision Card */}
        {latestRevision && (
          <div className="bg-[#192026] p-6 rounded-2xl border border-[#27313A]">
            <div className="flex justify-between items-center mb-4 border-b border-[#27313A] pb-3">
              <div>
                <h3 className="text-base font-serif text-[#D7B65D]">
                  Quotation Revision #{latestRevision.revision_number}
                </h3>
                <span className="text-xs text-[#A1A1AA]">
                  Status: <strong>{latestRevision.status.toUpperCase()}</strong>
                </span>
              </div>

              {latestRevision.status === 'issued' && (
                <button
                  onClick={() => handleAcceptRevision(latestRevision.revision_number)}
                  className="px-4 py-2 bg-[#D7B65D] text-[#11161B] text-xs font-bold rounded-xl hover:bg-[#E5C775] shadow-md transition-all"
                >
                  Accept Revision #{latestRevision.revision_number}
                </button>
              )}
            </div>

            <div className="flex justify-between items-center text-sm font-semibold">
              <span className="text-[#A1A1AA]">Total Gross Amount:</span>
              <span className="text-[#D7B65D] text-lg">
                £{(latestRevision.total_gross_pence / 100).toFixed(2)}
              </span>
            </div>
          </div>
        )}

        {/* Vehicle Movements List */}
        <div className="space-y-4">
          <h3 className="text-base font-serif text-[#EDEDED]">Planned Vehicle Deployments</h3>
          {booking.jobs?.map((job: any) => (
            <div
              key={job.id}
              className={`p-5 rounded-2xl border transition-all ${
                job.isCancelled
                  ? 'bg-[#1C1215] border-[#EF4444]/40 opacity-70'
                  : 'bg-[#192026] border-[#27313A]'
              }`}
            >
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-3">
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-0.5 rounded bg-[#27313A] text-[#D7B65D] text-xs font-bold">
                    Vehicle #{job.sequence}
                  </span>
                  <span className="text-sm font-medium">{job.vehicle?.name}</span>
                  {job.isCancelled && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#3B151E] text-[#F87171] font-bold">
                      CANCELLED
                    </span>
                  )}
                </div>

                <span className="text-xs text-[#A1A1AA]">
                  Day {job.dayNumber} • {new Date(job.pickupAt).toLocaleString('en-GB', { timeZone: 'Europe/London' })}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#A1A1AA]">
                <div>
                  <strong>Pickup:</strong> {job.pickupAddress}
                </div>
                <div>
                  <strong>Drop-off:</strong> {job.dropoffAddress}
                </div>
                <div>
                  <strong>Passengers:</strong> {job.passengers} pax ({job.largeSuitcases} suitcases, {job.cabinBags} bags)
                </div>
                {job.leadPassengerName && (
                  <div>
                    <strong>Lead Contact:</strong> {job.leadPassengerName}
                  </div>
                )}
              </div>

              {job.isCancelled && job.cancellationReason && (
                <div className="mt-3 text-xs text-[#FCA5A5] bg-[#3B151E]/40 p-2 rounded-lg">
                  <strong>Cancellation Reason:</strong> {job.cancellationReason}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Partial Cancellation Modal */}
        {showCancelModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
            <div className="bg-[#192026] max-w-lg w-full p-6 rounded-2xl border border-[#27313A] shadow-2xl">
              <h3 className="text-lg font-serif text-[#EDEDED] mb-2">Cancel Specific Vehicles</h3>
              <p className="text-xs text-[#A1A1AA] mb-4">
                Select the specific vehicle movements you wish to remove. Remaining vehicles and accepted terms will remain intact.
              </p>

              <div className="space-y-2 mb-4 max-h-48 overflow-y-auto">
                {booking.jobs?.filter((j: any) => !j.isCancelled).map((job: any) => (
                  <label key={job.id} className="flex items-center gap-3 p-2 bg-[#11161B] rounded-lg text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedJobIdsToCancel.includes(job.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedJobIdsToCancel([...selectedJobIdsToCancel, job.id]);
                        } else {
                          setSelectedJobIdsToCancel(selectedJobIdsToCancel.filter((id) => id !== job.id));
                        }
                      }}
                      className="rounded text-[#D7B65D]"
                    />
                    <span>#{job.sequence} Day {job.dayNumber}: {job.vehicle?.name} ({job.pickupAddress} → {job.dropoffAddress})</span>
                  </label>
                ))}
              </div>

              <div className="mb-4">
                <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Reason for Cancellation</label>
                <textarea
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Flight arrival cancelled for delegation group B"
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl p-2 text-xs outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="px-4 py-2 border border-[#27313A] text-xs text-[#A1A1AA] rounded-xl hover:text-white"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handlePartialCancel}
                  disabled={cancelling}
                  className="px-4 py-2 bg-[#EF4444] text-white text-xs font-bold rounded-xl hover:bg-[#DC2626]"
                >
                  {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Variation Request Modal */}
        {showVariationModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
            <div className="bg-[#192026] max-w-lg w-full p-6 rounded-2xl border border-[#27313A] shadow-2xl">
              <h3 className="text-lg font-serif text-[#EDEDED] mb-2">Request Itinerary Variation</h3>
              <p className="text-xs text-[#A1A1AA] mb-4">
                Submit timing, routing, or passenger count changes. Your current confirmed service remains active until changes are reviewed and quoted.
              </p>

              <div className="mb-4">
                <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Change Reason *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Schedule pushed back 2 hours due to summit extension"
                  value={variationReason}
                  onChange={(e) => setVariationReason(e.target.value)}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl p-2 text-xs outline-none"
                />
              </div>

              <div className="mb-4">
                <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Requested Timing & Movement Changes</label>
                <textarea
                  rows={3}
                  value={variationDiffNotes}
                  onChange={(e) => setVariationDiffNotes(e.target.value)}
                  placeholder="Specify which vehicle and date requires adjustment..."
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl p-2 text-xs outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowVariationModal(false)}
                  className="px-4 py-2 border border-[#27313A] text-xs text-[#A1A1AA] rounded-xl hover:text-white"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleVariationSubmit}
                  disabled={submittingVariation}
                  className="px-4 py-2 bg-[#D7B65D] text-[#11161B] text-xs font-bold rounded-xl hover:bg-[#E5C775]"
                >
                  {submittingVariation ? 'Submitting...' : 'Submit Variation Request'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
