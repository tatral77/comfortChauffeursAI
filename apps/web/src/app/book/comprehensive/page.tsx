'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createComprehensiveBooking, saveComprehensiveDraft } from '@/lib/api';

const EVENT_TYPES = [
  { value: 'corporate_event', label: 'Corporate Event / Roadshow' },
  { value: 'wedding', label: 'Wedding & Bridal Party' },
  { value: 'private_tour', label: 'Private UK Tour' },
  { value: 'vip_delegation', label: 'VIP Delegation / Embassy' },
  { value: 'diplomatic', label: 'Diplomatic Mission' },
  { value: 'sports_arts', label: 'Sports & Cultural Event' }
];

const VEHICLE_OPTIONS = [
  { slug: 'mercedes-benz-s-class-580-e', name: 'Mercedes-Benz S-Class 580 E', capacity: 3, luggage: 2 },
  { slug: 'mercedes-benz-e-class', name: 'Mercedes-Benz E-Class', capacity: 3, luggage: 2 },
  { slug: 'mercedes-benz-s-class-s-350-d', name: 'Mercedes-Benz S-Class S 350', capacity: 3, luggage: 2 },
  { slug: 'mercedes-benz-v-class-extra-long', name: 'Mercedes-Benz V-Class Extra Long', capacity: 7, luggage: 6 }
];

export default function ComprehensiveBookingPage() {
  const router = useRouter();
  const [step, setStep] = useState<number>(1);
  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [draftSavedMsg, setDraftSavedMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Step 1: Event Details
  const [eventDetails, setEventDetails] = useState({
    eventName: '',
    eventType: 'corporate_event',
    organiserName: '',
    organiserEmail: '',
    organiserPhone: '',
    billingParty: '',
    startDate: '',
    endDate: '',
    planningPassengerTotal: 6,
    specialInstructions: '',
    onsiteCoordinatorName: '',
    onsiteCoordinatorPhone: ''
  });

  // Step 2 & 3: Jobs
  const [jobs, setJobs] = useState<any[]>([
    {
      id: 'job-1',
      jobSequence: 1,
      dayNumber: 1,
      jobType: 'transfer',
      vehicleSlug: 'mercedes-benz-s-class-580-e',
      serviceType: 'point-to-point',
      pickupAddress: 'Heathrow Airport Terminal 5',
      pickupAt: '2027-04-10T10:00',
      dropoffAddress: 'The Connaught, Mayfair, London',
      dropoffAt: '2027-04-10T11:30',
      passengers: 2,
      largeSuitcases: 2,
      cabinBags: 2,
      leadPassengerName: 'Principal Guest',
      leadPassengerPhone: '+44 7700 900222',
      standbyDurationHours: 0,
      flightNumber: 'BA178',
      airline: 'British Airways',
      notes: 'Meet with VIP signboard at arrivals'
    },
    {
      id: 'job-2',
      jobSequence: 2,
      dayNumber: 1,
      jobType: 'transfer',
      vehicleSlug: 'mercedes-benz-v-class-extra-long',
      serviceType: 'point-to-point',
      pickupAddress: 'Heathrow Airport Terminal 5',
      pickupAt: '2027-04-10T10:15',
      dropoffAddress: 'The Connaught, Mayfair, London',
      dropoffAt: '2027-04-10T11:45',
      passengers: 6,
      largeSuitcases: 6,
      cabinBags: 4,
      leadPassengerName: 'Delegation Support Staff',
      leadPassengerPhone: '+44 7700 900333',
      standbyDurationHours: 0,
      flightNumber: 'BA178',
      airline: 'British Airways',
      notes: 'Delegation luggage and staff support'
    }
  ]);

  const [termsAccepted, setTermsAccepted] = useState<boolean>(true);

  // Add Job
  const handleAddJob = (vehicleSlug = 'mercedes-benz-s-class-580-e') => {
    const nextSeq = jobs.length + 1;
    setJobs([
      ...jobs,
      {
        id: `job-${Date.now()}`,
        jobSequence: nextSeq,
        dayNumber: 1,
        jobType: 'transfer',
        vehicleSlug,
        serviceType: 'point-to-point',
        pickupAddress: 'Central London',
        pickupAt: '2027-04-10T14:00',
        dropoffAddress: 'Event Venue',
        dropoffAt: '2027-04-10T16:00',
        passengers: 2,
        largeSuitcases: 2,
        cabinBags: 2,
        leadPassengerName: '',
        leadPassengerPhone: '',
        standbyDurationHours: 0,
        notes: ''
      }
    ]);
  };

  // Duplicate Job
  const handleDuplicateJob = (index: number) => {
    const target = jobs[index];
    const newJob = {
      ...target,
      id: `job-${Date.now()}`,
      jobSequence: jobs.length + 1,
      notes: target.notes ? `${target.notes} (Duplicate)` : ''
    };
    setJobs([...jobs, newJob]);
  };

  // Remove Job
  const handleRemoveJob = (index: number) => {
    if (jobs.length <= 1) {
      alert('At least one vehicle requirement is required.');
      return;
    }
    const updated = jobs.filter((_, i) => i !== index).map((j, i) => ({ ...j, jobSequence: i + 1 }));
    setJobs(updated);
  };

  // Update Job Field
  const updateJob = (index: number, field: string, val: any) => {
    const copy = [...jobs];
    copy[index] = { ...copy[index], [field]: val };
    setJobs(copy);
  };

  // Save Draft
  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setDraftSavedMsg('');
    try {
      const res = await saveComprehensiveDraft({
        stepCompleted: step,
        draftPayload: { eventDetails, jobs }
      });
      setDraftSavedMsg(`Draft saved securely. Reference ID: ${res.draftId.slice(0, 8)}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  // Submit Itinerary
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      // Format timestamps to ISO UTC
      const formattedJobs = jobs.map((j) => ({
        ...j,
        pickupAt: new Date(j.pickupAt).toISOString(),
        dropoffAt: new Date(j.dropoffAt).toISOString()
      }));

      const payload = {
        eventDetails,
        jobs: formattedJobs,
        termsAccepted
      };

      const res = await createComprehensiveBooking(payload);
      router.push(`/customer/comprehensive/${res.reference}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create comprehensive booking.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#11161B] text-[#EDEDED] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto">
        {/* Header Breadcrumb & Title */}
        <div className="mb-8">
          <Link href="/book" className="text-sm text-[#D7B65D] hover:underline mb-2 inline-block">
            ← Back to Single Transfer Booking
          </Link>
          <h1 className="text-3xl font-serif text-[#D7B65D] tracking-wide">
            Multi-Vehicle & Comprehensive Event Booking
          </h1>
          <p className="text-[#A1A1AA] text-sm mt-1">
            Build bespoke itineraries for roadshows, summits, weddings, and multi-car delegations with dedicated coordinator review.
          </p>
        </div>

        {/* Stepper Navigation */}
        <div className="grid grid-cols-4 gap-2 mb-8 bg-[#192026] p-2 rounded-xl border border-[#27313A]">
          {[
            { num: 1, label: '1. Event Details' },
            { num: 2, label: '2. Vehicle Fleet' },
            { num: 3, label: '3. Movements & Legs' },
            { num: 4, label: '4. Review & Submit' }
          ].map((s) => (
            <button
              key={s.num}
              onClick={() => setStep(s.num)}
              className={`py-2 px-3 text-xs sm:text-sm font-medium rounded-lg text-center transition-all ${
                step === s.num
                  ? 'bg-[#D7B65D] text-[#11161B] font-semibold shadow-md'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {draftSavedMsg && (
          <div className="mb-6 p-4 bg-[#14261C] border border-[#22C55E] text-[#86EFAC] rounded-xl text-sm flex justify-between items-center">
            <span>✓ {draftSavedMsg}</span>
            <button onClick={() => setDraftSavedMsg('')} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {errorMsg && (
          <div className="mb-6 p-4 bg-[#3B151E] border border-[#EF4444] text-[#FCA5A5] rounded-xl text-sm flex justify-between items-center">
            <span>✗ {errorMsg}</span>
            <button onClick={() => setErrorMsg('')} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {/* STEP 1: EVENT DETAILS */}
        {step === 1 && (
          <div className="bg-[#192026] p-6 sm:p-8 rounded-2xl border border-[#27313A] shadow-xl">
            <h2 className="text-xl font-serif text-[#EDEDED] mb-6 border-b border-[#27313A] pb-3">
              Event & Tour Overview
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Event / Delegation Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Mayfair Global Investment Summit 2027"
                  value={eventDetails.eventName}
                  onChange={(e) => setEventDetails({ ...eventDetails, eventName: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Event Type
                </label>
                <select
                  value={eventDetails.eventType}
                  onChange={(e) => setEventDetails({ ...eventDetails, eventType: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                >
                  {EVENT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Organiser / Booker Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={eventDetails.organiserName}
                  onChange={(e) => setEventDetails({ ...eventDetails, organiserName: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Organiser Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="organiser@example.com"
                  value={eventDetails.organiserEmail}
                  onChange={(e) => setEventDetails({ ...eventDetails, organiserEmail: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Organiser Phone *
                </label>
                <input
                  type="tel"
                  required
                  placeholder="+44 20 7946 0000"
                  value={eventDetails.organiserPhone}
                  onChange={(e) => setEventDetails({ ...eventDetails, organiserPhone: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Billing Entity / Company
                </label>
                <input
                  type="text"
                  placeholder="e.g. Sterling Capital Holdings Ltd"
                  value={eventDetails.billingParty}
                  onChange={(e) => setEventDetails({ ...eventDetails, billingParty: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Start Date *
                </label>
                <input
                  type="date"
                  required
                  value={eventDetails.startDate}
                  onChange={(e) => setEventDetails({ ...eventDetails, startDate: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  End Date *
                </label>
                <input
                  type="date"
                  required
                  value={eventDetails.endDate}
                  onChange={(e) => setEventDetails({ ...eventDetails, endDate: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Planning Total Passengers
                </label>
                <input
                  type="number"
                  min="1"
                  value={eventDetails.planningPassengerTotal}
                  onChange={(e) => setEventDetails({ ...eventDetails, planningPassengerTotal: parseInt(e.target.value) || 1 })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  On-Site Coordinator Contact
                </label>
                <input
                  type="text"
                  placeholder="Name and mobile phone"
                  value={eventDetails.onsiteCoordinatorName}
                  onChange={(e) => setEventDetails({ ...eventDetails, onsiteCoordinatorName: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs uppercase tracking-wider text-[#A1A1AA] mb-2 font-medium">
                  Special Instructions / Protocol Requirements
                </label>
                <textarea
                  rows={3}
                  placeholder="Security protocols, tarmac access, child seats, luggage transfers, or diplomatic convoy notes..."
                  value={eventDetails.specialInstructions}
                  onChange={(e) => setEventDetails({ ...eventDetails, specialInstructions: e.target.value })}
                  className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-4 py-3 text-sm focus:border-[#D7B65D] outline-none resize-none"
                />
              </div>
            </div>

            <div className="mt-8 flex justify-between items-center border-t border-[#27313A] pt-6">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={savingDraft}
                className="px-4 py-2 border border-[#27313A] text-[#A1A1AA] hover:text-white rounded-xl text-sm hover:bg-[#27313A] transition-all"
              >
                {savingDraft ? 'Saving Draft...' : 'Save Draft'}
              </button>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-6 py-2.5 bg-[#D7B65D] text-[#11161B] font-semibold rounded-xl text-sm hover:bg-[#E5C775] transition-all"
              >
                Continue to Fleet Selection →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: VEHICLE FLEET REQUIREMENTS */}
        {step === 2 && (
          <div className="bg-[#192026] p-6 sm:p-8 rounded-2xl border border-[#27313A] shadow-xl">
            <div className="flex justify-between items-center mb-6 border-b border-[#27313A] pb-3">
              <div>
                <h2 className="text-xl font-serif text-[#EDEDED]">
                  Vehicle Requirements & Allocations
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Every selected vehicle represents an individual editable job. Adding 3 vehicles expands into 3 independent jobs.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleAddJob('mercedes-benz-s-class-580-e')}
                  className="px-3 py-1.5 text-xs bg-[#27313A] text-[#D7B65D] hover:bg-[#34424E] rounded-lg transition-all"
                >
                  + Add Sedan
                </button>
                <button
                  type="button"
                  onClick={() => handleAddJob('mercedes-benz-v-class-extra-long')}
                  className="px-3 py-1.5 text-xs bg-[#27313A] text-[#D7B65D] hover:bg-[#34424E] rounded-lg transition-all"
                >
                  + Add MPV / Van
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {jobs.map((job, idx) => (
                <div key={job.id} className="p-4 bg-[#11161B] rounded-xl border border-[#27313A] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#27313A] text-[#D7B65D] text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <div>
                      <select
                        value={job.vehicleSlug}
                        onChange={(e) => updateJob(idx, 'vehicleSlug', e.target.value)}
                        className="bg-[#192026] border border-[#27313A] rounded-lg px-3 py-1.5 text-sm text-[#EDEDED] font-medium outline-none"
                      >
                        {VEHICLE_OPTIONS.map((v) => (
                          <option key={v.slug} value={v.slug}>
                            {v.name} (Max {v.capacity} pax, {v.luggage} bags)
                          </option>
                        ))}
                      </select>
                      <div className="text-xs text-[#A1A1AA] mt-1">
                        Day {job.dayNumber} • {job.jobType.toUpperCase()} • {job.pickupAddress} → {job.dropoffAddress}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={() => handleDuplicateJob(idx)}
                      className="px-2.5 py-1 text-xs border border-[#27313A] text-[#A1A1AA] hover:text-white rounded-lg hover:bg-[#192026]"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveJob(idx)}
                      className="px-2.5 py-1 text-xs border border-[#3B151E] text-[#F87171] hover:bg-[#3B151E] rounded-lg"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 flex justify-between items-center border-t border-[#27313A] pt-6">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 border border-[#27313A] text-[#A1A1AA] hover:text-white rounded-xl text-sm hover:bg-[#27313A]"
              >
                ← Back
              </button>

              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-6 py-2.5 bg-[#D7B65D] text-[#11161B] font-semibold rounded-xl text-sm hover:bg-[#E5C775] transition-all"
              >
                Configure Detailed Movements →
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: DETAILED MOVEMENTS & LEGS */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="bg-[#192026] p-6 rounded-2xl border border-[#27313A]">
              <h2 className="text-xl font-serif text-[#EDEDED] mb-2">
                Detailed Movements & Itinerary Legs
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Configure independent pickup/drop-off times, lead passenger contacts, and flight numbers for each vehicle.
              </p>
            </div>

            {jobs.map((job, idx) => (
              <div key={job.id} className="bg-[#192026] p-6 rounded-2xl border border-[#27313A] shadow-lg">
                <div className="flex justify-between items-center border-b border-[#27313A] pb-3 mb-4">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded bg-[#27313A] text-[#D7B65D] text-xs font-bold">
                      Vehicle #{idx + 1}
                    </span>
                    <span className="text-sm font-medium text-[#EDEDED]">
                      {VEHICLE_OPTIONS.find((v) => v.slug === job.vehicleSlug)?.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="text-xs text-[#A1A1AA]">Day:</label>
                    <input
                      type="number"
                      min="1"
                      value={job.dayNumber}
                      onChange={(e) => updateJob(idx, 'dayNumber', parseInt(e.target.value) || 1)}
                      className="w-14 bg-[#11161B] border border-[#27313A] rounded px-2 py-1 text-xs text-center outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Pickup Address *</label>
                    <input
                      type="text"
                      value={job.pickupAddress}
                      onChange={(e) => updateJob(idx, 'pickupAddress', e.target.value)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Drop-off Address *</label>
                    <input
                      type="text"
                      value={job.dropoffAddress}
                      onChange={(e) => updateJob(idx, 'dropoffAddress', e.target.value)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Pickup Date & Time (UTC) *</label>
                    <input
                      type="datetime-local"
                      value={job.pickupAt}
                      onChange={(e) => updateJob(idx, 'pickupAt', e.target.value)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Drop-off Date & Time (UTC) *</label>
                    <input
                      type="datetime-local"
                      value={job.dropoffAt}
                      onChange={(e) => updateJob(idx, 'dropoffAt', e.target.value)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] uppercase text-[#A1A1AA] mb-1">Passengers</label>
                      <input
                        type="number"
                        min="1"
                        value={job.passengers}
                        onChange={(e) => updateJob(idx, 'passengers', parseInt(e.target.value) || 1)}
                        className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-2 py-2 text-sm text-center outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] uppercase text-[#A1A1AA] mb-1">Suitcases</label>
                      <input
                        type="number"
                        min="0"
                        value={job.largeSuitcases}
                        onChange={(e) => updateJob(idx, 'largeSuitcases', parseInt(e.target.value) || 0)}
                        className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-2 py-2 text-sm text-center outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] uppercase text-[#A1A1AA] mb-1">Cabin Bags</label>
                      <input
                        type="number"
                        min="0"
                        value={job.cabinBags}
                        onChange={(e) => updateJob(idx, 'cabinBags', parseInt(e.target.value) || 0)}
                        className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-2 py-2 text-sm text-center outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Lead Passenger & Contact</label>
                    <input
                      type="text"
                      placeholder="e.g. Sir Arthur Sterling (+44 7911 123456)"
                      value={job.leadPassengerName}
                      onChange={(e) => updateJob(idx, 'leadPassengerName', e.target.value)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Flight Number (If Airport Leg)</label>
                    <input
                      type="text"
                      placeholder="e.g. BA178"
                      value={job.flightNumber}
                      onChange={(e) => updateJob(idx, 'flightNumber', e.target.value)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase text-[#A1A1AA] mb-1">Standby Duration (Hours)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      placeholder="0"
                      value={job.standbyDurationHours}
                      onChange={(e) => updateJob(idx, 'standbyDurationHours', parseFloat(e.target.value) || 0)}
                      className="w-full bg-[#11161B] border border-[#27313A] rounded-xl px-3 py-2 text-sm outline-none"
                    />
                  </div>
                </div>
              </div>
            ))}

            <div className="flex justify-between items-center bg-[#192026] p-4 rounded-xl border border-[#27313A]">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 border border-[#27313A] text-[#A1A1AA] hover:text-white rounded-xl text-sm"
              >
                ← Back
              </button>

              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-6 py-2.5 bg-[#D7B65D] text-[#11161B] font-semibold rounded-xl text-sm hover:bg-[#E5C775] transition-all"
              >
                Review Itinerary & Terms →
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: REVIEW & SUBMIT */}
        {step === 4 && (
          <div className="bg-[#192026] p-6 sm:p-8 rounded-2xl border border-[#27313A] shadow-xl">
            <h2 className="text-xl font-serif text-[#EDEDED] mb-4 border-b border-[#27313A] pb-3">
              Itinerary Summary & Submission
            </h2>

            <div className="bg-[#11161B] p-4 rounded-xl border border-[#27313A] mb-6">
              <h3 className="text-sm font-semibold text-[#D7B65D] mb-2">{eventDetails.eventName}</h3>
              <p className="text-xs text-[#A1A1AA]">
                <strong>Dates:</strong> {eventDetails.startDate} to {eventDetails.endDate} • <strong>Total Vehicles:</strong> {jobs.length} • <strong>Planning Guests:</strong> {eventDetails.planningPassengerTotal}
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1">
                <strong>Organiser:</strong> {eventDetails.organiserName} ({eventDetails.organiserEmail})
              </p>
            </div>

            <div className="space-y-3 mb-6">
              <h4 className="text-xs uppercase tracking-wider text-[#A1A1AA] font-bold">Planned Vehicles ({jobs.length})</h4>
              {jobs.map((j, i) => (
                <div key={j.id} className="p-3 bg-[#11161B] rounded-lg border border-[#27313A] text-xs flex justify-between items-center">
                  <div>
                    <span className="font-bold text-[#EDEDED]">#{i + 1} Day {j.dayNumber}:</span> {j.pickupAddress} → {j.dropoffAddress} ({j.passengers} pax)
                  </div>
                  <span className="text-[#D7B65D]">{VEHICLE_OPTIONS.find((v) => v.slug === j.vehicleSlug)?.name}</span>
                </div>
              ))}
            </div>

            <div className="mb-6">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="rounded border-[#27313A] text-[#D7B65D] focus:ring-0"
                />
                <span className="text-xs text-[#A1A1AA]">
                  I agree to Comfort Chauffeurs comprehensive event service terms and operational quotation policies.
                </span>
              </label>
            </div>

            <div className="flex justify-between items-center border-t border-[#27313A] pt-6">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2 border border-[#27313A] text-[#A1A1AA] hover:text-white rounded-xl text-sm"
              >
                ← Back
              </button>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="px-8 py-3 bg-[#D7B65D] text-[#11161B] font-bold rounded-xl text-sm hover:bg-[#E5C775] transition-all shadow-lg"
              >
                {submitting ? 'Submitting Comprehensive Request...' : 'Submit Multi-Vehicle Booking Request'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
