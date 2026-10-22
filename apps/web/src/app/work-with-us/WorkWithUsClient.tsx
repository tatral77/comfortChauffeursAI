'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { getStoredUser } from '../../lib/auth';
import { applyPartner, getMyApplications, submitPartnerApplication, uploadComplianceDocument, DOCUMENT_ACCEPT } from '../../lib/api';

export default function WorkWithUsPage() {
  const [user, setUser] = useState<any>(null);
  const [applicantType, setApplicantType] = useState<'independent_chauffeur' | 'company'>('independent_chauffeur');
  const [myApps, setMyApps] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [businessName, setBusinessName] = useState('');
  const [tradingName, setTradingName] = useState('');
  const [companyNumber, setCompanyNumber] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('London');
  const [postcode, setPostcode] = useState('');
  const [experienceYears, setExperienceYears] = useState('5');
  const [fleetSize, setFleetSize] = useState('3');
  const [tflOperatorLicence, setTflOperatorLicence] = useState('');
  const [tflOperatorExpiry, setTflOperatorExpiry] = useState('');
  const [phvDriverLicence, setPhvDriverLicence] = useState('');
  const [phvDriverExpiry, setPhvDriverExpiry] = useState('');
  const [serviceAreas, setServiceAreas] = useState<string[]>(['Greater London', 'Heathrow / M4']);

  // Document Upload State
  const [docType, setDocType] = useState('phv_driver_licence');
  const [docName, setDocName] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docExpiry, setDocExpiry] = useState('');

  useEffect(() => {
    const currentUser = getStoredUser();
    if (currentUser) {
      setUser(currentUser);
      setContactName(currentUser.fullName || '');
      setContactEmail(currentUser.email || '');
      setContactPhone(currentUser.phone || '');
      fetchExistingApps();
    }
  }, []);

  async function fetchExistingApps() {
    try {
      const apps = await getMyApplications();
      setMyApps(apps);
      if (apps.length > 0 && apps[0].form_data) {
        const d = typeof apps[0].form_data === 'string' ? JSON.parse(apps[0].form_data) : apps[0].form_data;
        if (d.businessName) setBusinessName(d.businessName);
        if (d.tradingName) setTradingName(d.tradingName);
        if (d.companyNumber) setCompanyNumber(d.companyNumber);
        if (d.vatNumber) setVatNumber(d.vatNumber);
        if (d.tflOperatorLicenceNumber) setTflOperatorLicence(d.tflOperatorLicenceNumber);
        if (d.phvDriverLicenceNumber) setPhvDriverLicence(d.phvDriverLicenceNumber);
      }
    } catch (e) {
      // Not logged in or no apps
    }
  }

  async function handleSave(isDraft: boolean) {
    if (!user) {
      setError('Please log in or register before submitting your partner application.');
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const payload = {
        applicantType,
        businessName: applicantType === 'company' ? businessName : `${contactName} Chauffeur Services`,
        tradingName: tradingName || undefined,
        companyNumber: companyNumber || undefined,
        vatNumber: vatNumber || undefined,
        contactName,
        contactEmail,
        contactPhone,
        addressLine1,
        city,
        postcode,
        experienceYears: parseInt(experienceYears, 10) || 1,
        fleetSize: applicantType === 'company' ? parseInt(fleetSize, 10) || 1 : 1,
        tflOperatorLicenceNumber: tflOperatorLicence || undefined,
        tflOperatorLicenceExpiry: tflOperatorExpiry || undefined,
        phvDriverLicenceNumber: phvDriverLicence || undefined,
        phvDriverLicenceExpiry: phvDriverExpiry || undefined,
        serviceAreas,
        isDraft
      };

      await applyPartner(payload);
      setMessage(isDraft ? 'Application draft saved successfully!' : 'Application submitted successfully for review!');
      await fetchExistingApps();
    } catch (err: any) {
      setError(err.message || 'Failed to save application');
    } finally {
      setLoading(false);
    }
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      setError('Please log in to upload compliance documents.');
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (!docFile) throw new Error('Choose a PDF, JPEG or PNG file (max 10 MB).');
      await uploadComplianceDocument({
        documentType: docType,
        documentName: docName || `${docType}_document.pdf`,
        file: docFile as File,
        expiryDate: docExpiry || undefined
      });
      setMessage('Document uploaded successfully to quarantine bucket for compliance audit.');
      setDocName('');
      setDocFile(null);
      setDocExpiry('');
    } catch (err: any) {
      setError(err.message || 'Failed to upload compliance document');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="public-light" style={{ minHeight: '100vh', background: '#F4F1E9', color: '#1B2430', fontFamily: 'Mulish, sans-serif', paddingBottom: '80px' }}>
      {/* Hero Header */}
      <div className="keep-dark" style={{ background: 'linear-gradient(180deg, #161C24 0%, #0A0D12 100%)', borderBottom: '1px solid #28313E', padding: '60px 24px', textAlign: 'center' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2.5rem', color: '#D7B65D', marginBottom: '12px', fontWeight: 600 }}>
          Work With Comfort Chauffeurs
        </h1>
        <p style={{ maxWidth: '650px', margin: '0 auto', color: '#9CA3AF', fontSize: '1.05rem', lineHeight: '1.6' }}>
          Join our distinguished network of elite independent chauffeurs and licensed luxury fleet operators. We provide high-value corporate transfers, diplomatic movements, and tailored executive assignments.
        </p>
      </div>

      <div style={{ maxWidth: '960px', margin: '40px auto', padding: '0 24px' }}>
        {/* Application Status Notification */}
        {myApps.length > 0 && (
          <div style={{ background: '#161C24', border: '1px solid #D7B65D', borderRadius: '8px', padding: '20px', marginBottom: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <span style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#D7B65D', fontWeight: 700 }}>
                Application Status
              </span>
              <span style={{ background: myApps[0].status === 'approved' ? '#065F46' : '#92400E', color: '#FFF', padding: '4px 10px', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600 }}>
                {myApps[0].status.toUpperCase()}
              </span>
            </div>
            <p style={{ color: '#E5E7EB', margin: 0, fontSize: '0.95rem' }}>
              Reference #{myApps[0].id.slice(0, 8)} • Type: {myApps[0].applicant_type === 'company' ? 'Company Fleet Operator' : 'Independent Chauffeur'}
            </p>
            {myApps[0].status === 'information_required' && (
              <p style={{ color: '#FCD34D', marginTop: '10px', fontSize: '0.9rem' }}>
                <strong>Information Required from Reviewer:</strong> {myApps[0].information_request_notes}
              </p>
            )}
            {myApps[0].status === 'approved' && (
              <div style={{ marginTop: '14px' }}>
                <Link
                  href={myApps[0].applicant_type === 'company' ? '/partner-company/dashboard' : '/external-chauffeur/dashboard'}
                  style={{ display: 'inline-block', background: '#D7B65D', color: '#0A0D12', padding: '10px 20px', borderRadius: '6px', fontWeight: 700, textDecoration: 'none' }}
                >
                  Enter Partner Portal →
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Auth Notice if guest */}
        {!user && (
          <div style={{ background: '#1F2937', border: '1px solid #374151', borderRadius: '8px', padding: '20px', marginBottom: '32px', textAlign: 'center' }}>
            <p style={{ color: '#D1D5DB', marginBottom: '14px' }}>
              To apply as a chauffeur or company operator, please log in with your verified credentials or create an account.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <Link href="/auth/login?redirect=/work-with-us" style={{ background: '#D7B65D', color: '#0A0D12', padding: '8px 18px', borderRadius: '4px', fontWeight: 700, textDecoration: 'none' }}>
                Log In
              </Link>
              <Link href="/auth/register?redirect=/work-with-us" style={{ background: 'transparent', border: '1px solid #D7B65D', color: '#D7B65D', padding: '8px 18px', borderRadius: '4px', fontWeight: 600, textDecoration: 'none' }}>
                Register Account
              </Link>
            </div>
          </div>
        )}

        {message && (
          <div style={{ background: '#064E3B', color: '#A7F3D0', padding: '12px 18px', borderRadius: '6px', marginBottom: '24px' }}>
            {message}
          </div>
        )}
        {error && (
          <div style={{ background: '#7F1D1D', color: '#FCA5A5', padding: '12px 18px', borderRadius: '6px', marginBottom: '24px' }}>
            {error}
          </div>
        )}

        {/* Applicant Path Selector */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '32px' }}>
          <button
            type="button"
            onClick={() => setApplicantType('independent_chauffeur')}
            style={{
              padding: '20px',
              borderRadius: '8px',
              background: applicantType === 'independent_chauffeur' ? '#1F2937' : '#111827',
              border: applicantType === 'independent_chauffeur' ? '2px solid #D7B65D' : '1px solid #374151',
              color: '#F3F4F6',
              cursor: 'pointer',
              textAlign: 'left'
            }}
          >
            <div style={{ color: '#D7B65D', fontWeight: 700, fontSize: '1.1rem', marginBottom: '6px' }}>
              Independent Chauffeur
            </div>
            <div style={{ color: '#9CA3AF', fontSize: '0.85rem', lineHeight: '1.4' }}>
              Licensed PCO/PHV driver operating your own luxury vehicle (Mercedes S-Class, V-Class, BMW 7, Range Rover).
            </div>
          </button>

          <button
            type="button"
            onClick={() => setApplicantType('company')}
            style={{
              padding: '20px',
              borderRadius: '8px',
              background: applicantType === 'company' ? '#1F2937' : '#111827',
              border: applicantType === 'company' ? '2px solid #D7B65D' : '1px solid #374151',
              color: '#F3F4F6',
              cursor: 'pointer',
              textAlign: 'left'
            }}
          >
            <div style={{ color: '#D7B65D', fontWeight: 700, fontSize: '1.1rem', marginBottom: '6px' }}>
              Chauffeuring Company / Fleet
            </div>
            <div style={{ color: '#9CA3AF', fontSize: '0.85rem', lineHeight: '1.4' }}>
              Licensed private hire operator managing multiple executive vehicles, coordinators, and professional drivers.
            </div>
          </button>
        </div>

        {/* Main Application Form */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '32px', marginBottom: '32px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.4rem', color: '#D7B65D', marginBottom: '24px' }}>
            {applicantType === 'company' ? 'Company Fleet Operator Application' : 'Independent Chauffeur Application'}
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
            {applicantType === 'company' && (
              <>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Registered Business Name *</label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Mayfair Executive Cars Ltd"
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Trading Name (if different)</label>
                  <input
                    type="text"
                    value={tradingName}
                    onChange={(e) => setTradingName(e.target.value)}
                    placeholder="e.g. Mayfair Chauffeurs"
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Companies House Number</label>
                  <input
                    type="text"
                    value={companyNumber}
                    onChange={(e) => setCompanyNumber(e.target.value)}
                    placeholder="e.g. 12345678"
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>VAT Registration Number</label>
                  <input
                    type="text"
                    value={vatNumber}
                    onChange={(e) => setVatNumber(e.target.value)}
                    placeholder="e.g. GB 987 6543 21"
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>TfL Private Hire Operator Licence Number</label>
                  <input
                    type="text"
                    value={tflOperatorLicence}
                    onChange={(e) => setTflOperatorLicence(e.target.value)}
                    placeholder="e.g. 01234/01/01"
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Operator Licence Expiry Date</label>
                  <input
                    type="date"
                    value={tflOperatorExpiry}
                    onChange={(e) => setTflOperatorExpiry(e.target.value)}
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
              </>
            )}

            {applicantType === 'independent_chauffeur' && (
              <>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>TfL PHV Driver Licence Number *</label>
                  <input
                    type="text"
                    value={phvDriverLicence}
                    onChange={(e) => setPhvDriverLicence(e.target.value)}
                    placeholder="e.g. 293847"
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>PHV Driver Licence Expiry Date *</label>
                  <input
                    type="date"
                    value={phvDriverExpiry}
                    onChange={(e) => setPhvDriverExpiry(e.target.value)}
                    style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
                  />
                </div>
              </>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Contact Person Full Name *</label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Email Address *</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Phone Number *</label>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Address Line 1 *</label>
              <input
                type="text"
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                placeholder="Street address"
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>City *</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Postcode *</label>
              <input
                type="text"
                value={postcode}
                onChange={(e) => setPostcode(e.target.value)}
                placeholder="e.g. W1K 7AA"
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '16px', marginTop: '28px' }}>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={loading}
              style={{ padding: '12px 24px', background: '#374151', color: '#FFF', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={loading}
              style={{ padding: '12px 28px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
            >
              Submit Application
            </button>
          </div>
        </div>

        {/* Upload Compliance Evidence Section */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '8px', padding: '32px' }}>
          <h2 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.4rem', color: '#D7B65D', marginBottom: '12px' }}>
            Compliance Document Upload & Quarantine
          </h2>
          <p style={{ color: '#9CA3AF', fontSize: '0.9rem', marginBottom: '20px' }}>
            All uploads are securely encrypted and held in a quarantine vault until audited by Comfort Chauffeurs operations. Mandatory documents include: TfL Operator Licence / PHV Driver Licence, Hire & Reward Insurance, MOT Certificate, and V5C Logbook.
          </p>

          <form onSubmit={handleUploadDoc} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Document Type *</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              >
                <option value="phv_driver_licence">TfL PHV Driver Licence</option>
                <option value="dvla_licence">DVLA Driving Licence</option>
                <option value="hire_and_reward_insurance">Hire & Reward Insurance Certificate</option>
                <option value="mot_certificate">MOT Test Certificate</option>
                <option value="v5c_logbook">V5C Vehicle Registration Logbook</option>
                <option value="public_liability_insurance">Public Liability Insurance</option>
                <option value="tfl_operator_licence">TfL Private Hire Operator Licence</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Document Name / Label *</label>
              <input
                type="text"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="e.g. PHV_Driver_Licence_2026.pdf"
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Document File URL / Vault Path *</label>
              <input
              type="file"
              accept={DOCUMENT_ACCEPT}
              onChange={(e) => setDocFile(e.target.files?.[0] || null)}
              style={{ width: '100%', padding: '8px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
            />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', color: '#9CA3AF', marginBottom: '6px' }}>Document Expiry Date *</label>
              <input
                type="date"
                value={docExpiry}
                onChange={(e) => setDocExpiry(e.target.value)}
                style={{ width: '100%', padding: '10px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }}
              />
            </div>

            <div style={{ gridColumn: 'span 2', marginTop: '10px' }}>
              <button
                type="submit"
                disabled={loading}
                style={{ padding: '10px 24px', background: '#2563EB', color: '#FFF', border: 'none', borderRadius: '4px', fontWeight: 600, cursor: 'pointer' }}
              >
                Upload Document to Quarantine
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
