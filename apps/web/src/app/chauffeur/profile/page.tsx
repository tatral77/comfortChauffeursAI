'use client';

import React, { useEffect, useState } from 'react';
import { getChauffeurProfile } from '../../../lib/api';
import { LoadingState } from '@/components/LoadingState';

export default function ChauffeurProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProfile() {
      try {
        const data = await getChauffeurProfile();
        setProfile(data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, []);

  if (loading) {
    return <LoadingState message="Loading profile & credentials..." />;
  }

  if (!profile) {
    return <div style={{ color: '#EF4444' }}>Profile not found.</div>;
  }

  const docs = [
    { name: 'London PHV Driver Licence', number: profile.phv_driver_licence_number, expiry: profile.phv_driver_licence_expiry },
    { name: 'DVLA Driving Licence', number: profile.dvla_driving_licence_number, expiry: profile.dvla_driving_licence_expiry },
    { name: 'Enhanced DBS Background Check', number: 'Verified on File', expiry: profile.dbs_check_expiry },
    { name: 'Group 2 Medical Examination', number: 'Doctor Certified', expiry: profile.medical_check_expiry },
  ];

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: 0 }}>
          Chauffeur Identity & Compliance Credentials
        </h1>
        <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
          Official London Transport regulatory records and verified credentials
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
        {/* Personal Details */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
          <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            Personal Details
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>CALLSIGN</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#D7B65D', marginTop: '2px' }}>{profile.callsign}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>FULL NAME</div>
              <div style={{ fontSize: '1rem', fontWeight: 600, color: '#F3F4F6', marginTop: '2px' }}>{profile.full_name}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>REGISTERED EMAIL</div>
              <div style={{ fontSize: '0.95rem', color: '#E5E7EB', marginTop: '2px' }}>{profile.email}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>DIRECT CONTACT PHONE</div>
              <div style={{ fontSize: '0.95rem', color: '#38BDF8', marginTop: '2px' }}>{profile.phone}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>EMPLOYMENT STATUS</div>
              <div style={{ marginTop: '2px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', background: '#064E3B', color: '#34D399' }}>
                  {profile.employment_status.toUpperCase()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Credentials & Validity */}
        <div style={{ background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '24px' }}>
          <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
            Licence Documents & Expiry
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {docs.map((doc, idx) => {
              const isExpired = new Date(doc.expiry) < new Date();
              return (
                <div key={idx} style={{ padding: '12px 14px', background: '#1F2937', borderRadius: '8px', border: isExpired ? '1px solid #EF4444' : '1px solid #374151' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontWeight: 600, color: '#F3F4F6', fontSize: '0.9rem' }}>{doc.name}</div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', background: isExpired ? '#7F1D1D' : '#064E3B', color: isExpired ? '#F87171' : '#34D399' }}>
                      {isExpired ? 'EXPIRED' : 'VALID'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#9CA3AF', marginTop: '4px' }}>
                    Reference: <strong style={{ color: '#E5E7EB' }}>{doc.number}</strong>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: isExpired ? '#F87171' : '#10B981', marginTop: '2px' }}>
                    Valid Until: {new Date(doc.expiry).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
