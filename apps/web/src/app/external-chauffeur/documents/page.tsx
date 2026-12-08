'use client';

import React, { useEffect, useState } from 'react';
import { getMyComplianceDocuments, uploadComplianceDocument, getDocumentDownloadUrl, DOCUMENT_ACCEPT } from '../../../lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function ExternalChauffeurDocuments() {
  const dlg = useDialogs();
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [docType, setDocType] = useState('phv_driver_licence');
  const [docName, setDocName] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docExpiry, setDocExpiry] = useState('');

  const tick = useLiveTick();
  useEffect(() => {
    loadDocs();
  }, [tick]);

  async function loadDocs() {
    try {
      const data = await getMyComplianceDocuments();
      setDocs(data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      if (!docFile) throw new Error('Choose a PDF, JPEG or PNG file (max 10 MB).');
      await uploadComplianceDocument({
        documentType: docType,
        documentName: docName || `${docType}.pdf`,
        file: docFile as File,
        expiryDate: docExpiry || undefined
      });
      setMessage('Document uploaded to quarantine vault for audit.');
      setDocName('');
      setDocFile(null);
      setDocExpiry('');
      await loadDocs();
    } catch (err: any) {
      setError(err.message || 'Failed to upload document');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(docId: string) {
    try {
      const res = await getDocumentDownloadUrl(docId);
      window.open(res.downloadUrl, '_blank');
    } catch (err: any) {
      dlg.notify(err.message || 'Cannot access document', 'error');
    }
  }

  if (loading) {
    return <LoadingState message="Loading compliance vault..." />;
  }

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 8px 0' }}>
          Compliance & Regulatory Vault
        </h1>
        <p style={{ color: '#9CA3AF', margin: 0 }}>
          Maintain active verified TfL licences, motor insurance, and DBS documentation to remain eligible for assignment offers.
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

      {/* Upload Form */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px', marginBottom: '32px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Upload Updated Compliance Credential
        </h2>
        <form onSubmit={handleUpload} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            >
              <option value="phv_driver_licence">TfL PHV Driver Licence</option>
              <option value="dvla_licence">DVLA Driving Licence</option>
              <option value="hire_and_reward_insurance">Hire & Reward Insurance</option>
              <option value="mot_certificate">MOT Certificate</option>
              <option value="v5c_logbook">V5C Logbook</option>
              <option value="dbs_certificate">Enhanced DBS Certificate</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Document Label</label>
            <input
              type="text"
              placeholder="e.g. PHV_Licence_2026.pdf"
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Document file (PDF, JPEG or PNG, max 10 MB)</label>
            <input
              type="file"
              accept={DOCUMENT_ACCEPT}
              onChange={(e) => setDocFile(e.target.files?.[0] || null)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#9CA3AF', marginBottom: '4px' }}>Expiry Date</label>
            <input
              type="date"
              value={docExpiry}
              onChange={(e) => setDocExpiry(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="submit"
              disabled={uploading}
              style={{ padding: '8px 20px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer', height: '38px', width: '100%' }}
            >
              {uploading ? 'Uploading...' : 'Upload securely'}
            </button>
          </div>
        </form>
      </div>

      {/* Existing Documents List */}
      <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '24px' }}>
        <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.25rem', color: '#D7B65D', marginBottom: '16px' }}>
          Document Audit History
        </h2>

        {docs.length === 0 ? (
          <p style={{ color: '#9CA3AF', margin: 0 }}>No compliance documents uploaded yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {docs.map((doc) => {
              const isApproved = doc.status === 'approved';
              const isQuarantined = doc.status === 'quarantined';
              const isRejected = doc.status === 'rejected';

              return (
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
                      <span style={{ fontWeight: 600, color: '#FFF' }}>{doc.document_name}</span>
                      <span
                        style={{
                          background: isApproved ? '#065F46' : isQuarantined ? '#78350F' : '#7F1D1D',
                          color: isApproved ? '#A7F3D0' : isQuarantined ? '#FDE68A' : '#FCA5A5',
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
                      Type: {doc.document_type} • Expiry: {doc.expiry_date ? new Date(doc.expiry_date).toLocaleDateString() : 'N/A'}
                    </div>
                    {isRejected && doc.rejection_reason && (
                      <div style={{ color: '#F87171', fontSize: '0.8rem', marginTop: '4px' }}>
                        Rejection reason: {doc.rejection_reason}
                      </div>
                    )}
                  </div>

                  <div>
                    <button
                      onClick={() => handleDownload(doc.id)}
                      style={{
                        background: 'transparent',
                        border: '1px solid #374151',
                        color: '#D7B65D',
                        padding: '6px 14px',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                    >
                      Authorised Download ↗
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
