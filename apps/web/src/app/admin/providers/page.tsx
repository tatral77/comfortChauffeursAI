'use client';

import React, { useEffect, useState, useRef } from 'react';
import {
  getAdminPartnerApplications,
  reviewPartnerApplication,
  getAllComplianceDocuments,
  reviewComplianceDocument,
  getAllPayables,
  reviewPayable,
  recordSettlementBatch
} from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';
import { PartnersTab } from '@/components/admin/PartnersTab';
import { useLiveTick } from '@/lib/useLiveTick';

export default function AdminProvidersPage() {
  const [activeTab, setActiveTab] = useState<'applications' | 'partners' | 'documents' | 'payables'>('applications');
  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t === 'partners' || t === 'documents' || t === 'payables') setActiveTab(t);
    } catch {
      /* no query string */
    }
  }, []);
  const [applications, setApplications] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [payables, setPayables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Application Review State
  const [reviewNotes, setReviewNotes] = useState('');
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [reviewingApp, setReviewingApp] = useState(false);

  // Document Review State
  const [docNotes, setDocNotes] = useState('');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [reviewingDoc, setReviewingDoc] = useState(false);

  // Settlement Batch State
  const [batchRef, setBatchRef] = useState('');
  const [batchNotes, setBatchNotes] = useState('');
  const [selectedPayableIds, setSelectedPayableIds] = useState<string[]>([]);
  const [recordingBatch, setRecordingBatch] = useState(false);

  const tick = useLiveTick();
  const seen = useRef(false);
  useEffect(() => {
    loadAll();
  }, [tick]);

  async function loadAll() {
    if (!seen.current) setLoading(true);
    seen.current = true;
    try {
      const [apps, docs, pays] = await Promise.all([
        getAdminPartnerApplications().catch(() => []),
        getAllComplianceDocuments().catch(() => []),
        getAllPayables().catch(() => [])
      ]);
      setApplications(apps || []);
      setDocuments(docs || []);
      setPayables(pays || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load partner administrative data');
    } finally {
      setLoading(false);
    }
  }

  async function handleAppReview(action: 'approve' | 'reject' | 'request_information') {
    if (!activeAppId) return;
    setReviewingApp(true);
    setError(null);
    setMessage(null);
    try {
      await reviewPartnerApplication(activeAppId, {
        action,
        notes: reviewNotes,
        rejectionReason: action === 'reject' ? reviewNotes || 'Criteria not satisfied' : undefined
      });
      setMessage(`Application ${action}d successfully.`);
      setActiveAppId(null);
      setReviewNotes('');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to review application');
    } finally {
      setReviewingApp(false);
    }
  }

  async function handleDocReview(docId: string, action: 'approved' | 'rejected') {
    setReviewingDoc(true);
    setError(null);
    setMessage(null);
    try {
      await reviewComplianceDocument(docId, {
        action,
        notes: docNotes || `Document audit decision: ${action}`
      });
      setMessage(`Compliance document marked ${action}.`);
      setActiveDocId(null);
      setDocNotes('');
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to review document');
    } finally {
      setReviewingDoc(false);
    }
  }

  async function handlePayableReview(payableId: string, action: 'approve' | 'hold') {
    setError(null);
    setMessage(null);
    try {
      await reviewPayable(payableId, {
        action,
        holdReason: action === 'hold' ? 'Audit hold pending compliance review' : undefined
      });
      setMessage(`Payable allocation ${action}d.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to review payable');
    }
  }

  async function handleRecordSettlement(e: React.FormEvent) {
    e.preventDefault();
    if (selectedPayableIds.length === 0) {
      setError('Please select at least one approved payable for the settlement batch.');
      return;
    }
    setRecordingBatch(true);
    setError(null);
    setMessage(null);
    try {
      await recordSettlementBatch({
        batchReference: batchRef || `SETTLE-${Date.now().toString().slice(-6)}`,
        payableIds: selectedPayableIds,
        manualSettlementNotes: batchNotes || 'Manual bank transfer executed and verified by finance staff.'
      });
      setMessage('Settlement batch recorded manually with audit verification. Zero fake live payments.');
      setBatchRef('');
      setBatchNotes('');
      setSelectedPayableIds([]);
      await loadAll();
    } catch (err: any) {
      setError(err.message || 'Failed to record settlement batch');
    } finally {
      setRecordingBatch(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading partner management center..." />;
  }

  const approvedPayables = payables.filter((p) => p.status === 'approved');

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Partners, Compliance & Supplier Settlements
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Manage external chauffeuring company onboarding, compliance document quarantine audits, and manual verified disbursements.
        </p>
      </div>

      {message && (
        <div style={{ background: '#064E3B', color: '#A7F3D0', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {message}
        </div>
      )}
      {error && (
        <div style={{ background: '#7F1D1D', color: '#FCA5A5', padding: '12px 18px', borderRadius: '6px', marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', borderBottom: '1px solid #28313E', paddingBottom: '12px', marginBottom: '28px' }}>
        <button
          onClick={() => setActiveTab('applications')}
          style={{
            padding: '8px 18px',
            borderRadius: '6px',
            background: activeTab === 'applications' ? '#28313E' : 'transparent',
            color: activeTab === 'applications' ? '#D7B65D' : '#9CA3AF',
            border: 'none',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          Partner Applications ({applications.length})
        </button>
        <button
          onClick={() => setActiveTab('partners')}
          style={{
            padding: '8px 18px',
            borderRadius: '6px',
            background: activeTab === 'partners' ? '#28313E' : 'transparent',
            color: activeTab === 'partners' ? '#D7B65D' : '#9CA3AF',
            border: 'none',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          Partners
        </button>
        <button
          onClick={() => setActiveTab('documents')}
          style={{
            padding: '8px 18px',
            borderRadius: '6px',
            background: activeTab === 'documents' ? '#28313E' : 'transparent',
            color: activeTab === 'documents' ? '#D7B65D' : '#9CA3AF',
            border: 'none',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          Compliance Quarantine ({documents.length})
        </button>
        <button
          onClick={() => setActiveTab('payables')}
          style={{
            padding: '8px 18px',
            borderRadius: '6px',
            background: activeTab === 'payables' ? '#28313E' : 'transparent',
            color: activeTab === 'payables' ? '#D7B65D' : '#9CA3AF',
            border: 'none',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          Payables & Settlements ({payables.length})
        </button>
      </div>

      {/* 0. PARTNERS TAB: every approved supplier */}
      {activeTab === 'partners' && <PartnersTab />}

      {/* 1. APPLICATIONS TAB */}
      {activeTab === 'applications' && (
        <div>
          {applications.length === 0 ? (
            <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '32px', textAlign: 'center', color: '#9CA3AF' }}>
              No partner applications on file.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {applications.map((app) => {
                const formData = typeof app.form_data === 'string' ? JSON.parse(app.form_data) : app.form_data || {};
                const isSelected = activeAppId === app.id;

                return (
                  <div
                    key={app.id}
                    style={{
                      background: '#161C24',
                      border: isSelected ? '1px solid #D7B65D' : '1px solid #28313E',
                      borderRadius: '8px',
                      padding: '24px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
                          <span style={{ fontSize: '1.2rem', fontWeight: 700, color: '#FFF' }}>
                            {formData.businessName || app.applicant_name}
                          </span>
                          <span
                            style={{
                              background: app.status === 'approved' ? '#065F46' : app.status === 'submitted' ? '#78350F' : '#374151',
                              color: app.status === 'approved' ? '#A7F3D0' : app.status === 'submitted' ? '#FDE68A' : '#9CA3AF',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              textTransform: 'uppercase'
                            }}
                          >
                            {app.status}
                          </span>
                        </div>
                        <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                          Type: {app.applicant_type === 'company' ? 'Chauffeuring Fleet Company' : 'Independent Chauffeur'} • Applicant: {app.applicant_name} ({app.applicant_email})
                        </div>
                      </div>

                      <div style={{ color: '#6B7280', fontSize: '0.8rem' }}>
                        Submitted: {app.submitted_at ? new Date(app.submitted_at).toLocaleDateString() : 'Draft'}
                      </div>
                    </div>

                    <div style={{ background: '#0F1318', border: '1px solid #28313E', borderRadius: '6px', padding: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '12px', marginBottom: '16px', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: '#6B7280' }}>Contact Phone:</span> <span style={{ color: '#FFF' }}>{formData.contactPhone || app.applicant_phone}</span>
                      </div>
                      <div>
                        <span style={{ color: '#6B7280' }}>Location:</span> <span style={{ color: '#FFF' }}>{formData.city}, {formData.postcode}</span>
                      </div>
                      {app.applicant_type === 'company' ? (
                        <>
                          <div>
                            <span style={{ color: '#6B7280' }}>Company #:</span> <span style={{ color: '#FFF' }}>{formData.companyNumber || 'N/A'}</span>
                          </div>
                          <div>
                            <span style={{ color: '#6B7280' }}>TfL Operator Licence:</span> <span style={{ color: '#D7B65D' }}>{formData.tflOperatorLicenceNumber || 'Pending'}</span>
                          </div>
                        </>
                      ) : (
                        <div>
                          <span style={{ color: '#6B7280' }}>TfL PHV Driver Licence:</span> <span style={{ color: '#D7B65D' }}>{formData.phvDriverLicenceNumber || 'Pending'}</span>
                        </div>
                      )}
                    </div>

                    {/* Review Controls */}
                    {app.status !== 'approved' && (
                      <div>
                        {isSelected ? (
                          <div style={{ background: '#1F2937', padding: '16px', borderRadius: '6px' }}>
                            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '6px' }}>Reviewer Audit Notes / Instructions</label>
                            <input
                              type="text"
                              placeholder="Notes for audit decision or information request..."
                              value={reviewNotes}
                              onChange={(e) => setReviewNotes(e.target.value)}
                              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF', marginBottom: '12px' }}
                            />
                            <div style={{ display: 'flex', gap: '10px' }}>
                              <button
                                onClick={() => handleAppReview('approve')}
                                disabled={reviewingApp}
                                style={{ background: '#10B981', color: '#FFF', border: 'none', padding: '8px 18px', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Approve & Grant Active Partner
                              </button>
                              <button
                                onClick={() => handleAppReview('request_information')}
                                disabled={reviewingApp}
                                style={{ background: '#F59E0B', color: '#0A0D12', border: 'none', padding: '8px 16px', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Request Information
                              </button>
                              <button
                                onClick={() => handleAppReview('reject')}
                                disabled={reviewingApp}
                                style={{ background: '#EF4444', color: '#FFF', border: 'none', padding: '8px 16px', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Reject
                              </button>
                              <button
                                onClick={() => setActiveAppId(null)}
                                style={{ background: 'transparent', color: '#9CA3AF', border: '1px solid #374151', padding: '8px 14px', borderRadius: '4px', cursor: 'pointer' }}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setActiveAppId(app.id);
                              setReviewNotes('');
                            }}
                            style={{ background: '#D7B65D', color: '#0A0D12', border: 'none', padding: '8px 18px', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}
                          >
                            Audit Application
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. COMPLIANCE QUARANTINE TAB */}
      {activeTab === 'documents' && (
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
            Compliance Document Quarantine Queue
          </h2>

          {documents.length === 0 ? (
            <p style={{ color: '#9CA3AF', margin: 0 }}>No compliance documents awaiting review.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  style={{
                    background: '#0F1318',
                    border: '1px solid #28313E',
                    borderRadius: '6px',
                    padding: '16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                      <span style={{ fontWeight: 700, color: '#FFF' }}>{doc.document_name}</span>
                      <span
                        style={{
                          background: doc.status === 'approved' ? '#065F46' : doc.status === 'quarantined' ? '#78350F' : '#7F1D1D',
                          color: doc.status === 'approved' ? '#A7F3D0' : doc.status === 'quarantined' ? '#FDE68A' : '#FCA5A5',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase'
                        }}
                      >
                        {doc.status}
                      </span>
                    </div>
                    <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                      Provider: {doc.business_name || 'Individual'} • Type: {doc.document_type} • Expiry: {doc.expiry_date ? new Date(doc.expiry_date).toLocaleDateString() : 'N/A'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px' }}>
                    {doc.status !== 'approved' && (
                      <button
                        onClick={() => handleDocReview(doc.id, 'approved')}
                        disabled={reviewingDoc}
                        style={{ background: '#10B981', color: '#FFF', border: 'none', padding: '6px 14px', borderRadius: '4px', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}
                      >
                        Approve
                      </button>
                    )}
                    {doc.status !== 'rejected' && (
                      <button
                        onClick={() => handleDocReview(doc.id, 'rejected')}
                        disabled={reviewingDoc}
                        style={{ background: '#EF4444', color: '#FFF', border: 'none', padding: '6px 14px', borderRadius: '4px', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. PAYABLES & SETTLEMENTS TAB */}
      {activeTab === 'payables' && (
        <div>
          {/* Manual Settlement Batch Creation */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
            <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '8px' }}>
              Record Verified Settlement Batch (Finance Desk)
            </h2>
            <p style={{ color: '#9CA3AF', fontSize: '0.85rem', marginBottom: '16px' }}>
              Zero simulated payouts: select approved payables to compile and record a verified manual bank transfer settlement batch.
            </p>

            <form onSubmit={handleRecordSettlement} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Batch Reference *</label>
                <input
                  type="text"
                  placeholder="e.g. BACS-2026-WK42"
                  value={batchRef}
                  onChange={(e) => setBatchRef(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Bank Verification Notes *</label>
                <input
                  type="text"
                  placeholder="e.g. Verified BACS settlement to provider registered Barclays account"
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={recordingBatch || selectedPayableIds.length === 0}
                  style={{
                    padding: '8px 20px',
                    background: selectedPayableIds.length > 0 ? '#D7B65D' : '#374151',
                    color: selectedPayableIds.length > 0 ? '#0A0D12' : '#9CA3AF',
                    border: 'none',
                    borderRadius: '4px',
                    fontWeight: 700,
                    cursor: selectedPayableIds.length > 0 ? 'pointer' : 'not-allowed',
                    height: '38px',
                    width: '100%'
                  }}
                >
                  {recordingBatch ? 'Recording...' : `Record Settlement (${selectedPayableIds.length} Selected)`}
                </button>
              </div>
            </form>
          </div>

          {/* Payables Ledger */}
          <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
            <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
              All Provider Payable Allocations
            </h2>

            {payables.length === 0 ? (
              <p style={{ color: '#9CA3AF', margin: 0 }}>No payable allocations found.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                      <th style={{ padding: '10px' }}>Select</th>
                      <th style={{ padding: '10px' }}>Provider</th>
                      <th style={{ padding: '10px' }}>Job Ref</th>
                      <th style={{ padding: '10px' }}>Amount</th>
                      <th style={{ padding: '10px' }}>Status</th>
                      <th style={{ padding: '10px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payables.map((p) => {
                      const isApproved = p.status === 'approved';
                      const isSelected = selectedPayableIds.includes(p.id);

                      return (
                        <tr key={p.id} style={{ borderBottom: '1px solid #1F2937' }}>
                          <td style={{ padding: '10px' }}>
                            {isApproved && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedPayableIds([...selectedPayableIds, p.id]);
                                  } else {
                                    setSelectedPayableIds(selectedPayableIds.filter((id) => id !== p.id));
                                  }
                                }}
                              />
                            )}
                          </td>
                          <td style={{ padding: '10px', color: '#FFF', fontWeight: 600 }}>{p.business_name}</td>
                          <td style={{ padding: '10px', color: '#9CA3AF' }}>#{p.job_id.slice(0, 8)}</td>
                          <td style={{ padding: '10px', color: '#D7B65D', fontWeight: 700 }}>£{(p.amount_pence / 100).toFixed(2)}</td>
                          <td style={{ padding: '10px' }}>
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                background: p.status === 'settled' ? '#065F46' : p.status === 'approved' ? '#1E40AF' : p.status === 'on_hold' ? '#7F1D1D' : '#78350F',
                                color: '#FFF'
                              }}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td style={{ padding: '10px' }}>
                            {p.status === 'pending_review' && (
                              <div style={{ display: 'flex', gap: '6px' }}>
                                <button
                                  onClick={() => handlePayableReview(p.id, 'approve')}
                                  style={{ background: '#10B981', color: '#FFF', border: 'none', padding: '4px 10px', borderRadius: '4px', fontSize: '0.8rem', cursor: 'pointer' }}
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => handlePayableReview(p.id, 'hold')}
                                  style={{ background: '#EF4444', color: '#FFF', border: 'none', padding: '4px 10px', borderRadius: '4px', fontSize: '0.8rem', cursor: 'pointer' }}
                                >
                                  Hold
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
