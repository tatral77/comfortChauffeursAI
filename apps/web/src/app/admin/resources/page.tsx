'use client';

import React, { useEffect, useState } from 'react';
import {
  getAdminVehicles,
  createAdminVehicle,
  getAdminChauffeurs,
  createAdminChauffeur,
  getAdminLeaveRequests,
  reviewAdminLeaveRequest,
  getAdminDefectReports,
  resolveAdminDefectReport
} from '@/lib/api';

export default function AdminResourcesPage() {
  const [activeTab, setActiveTab] = useState<'vehicles' | 'chauffeurs' | 'leave_defects'>('vehicles');
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [chauffeurs, setChauffeurs] = useState<any[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);
  const [defects, setDefects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Vehicle Modal State
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [newPlate, setNewPlate] = useState('');
  const [newMake, setNewMake] = useState('Mercedes-Benz');
  const [newModel, setNewModel] = useState('');
  const [newYear, setNewYear] = useState('2025');
  const [newColour, setNewColour] = useState('Black');
  const [newSeats, setNewSeats] = useState('3');
  const [newMotExp, setNewMotExp] = useState('2027-10-15');
  const [newInsExp, setNewInsExp] = useState('2027-10-15');
  const [newPhvExp, setNewPhvExp] = useState('2027-10-15');
  const [newPhvNum, setNewPhvNum] = useState('PHV-LON-9001');

  // New Chauffeur Modal State
  const [showChauffeurModal, setShowChauffeurModal] = useState(false);
  const [cEmail, setCEmail] = useState('');
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('+44 20 3617 1140');
  const [cCallsign, setCCallsign] = useState('');
  const [cPhvNum, setCPhvNum] = useState('PHV-LDN-9901');
  const [cPhvExp, setCPhvExp] = useState('2028-10-15');
  const [cDvlaNum, setCDvlaNum] = useState('DVLA881920LD');
  const [cDvlaExp, setCDvlaExp] = useState('2029-10-15');
  const [cDbsExp, setCDbsExp] = useState('2028-05-01');
  const [cMedExp, setCMedExp] = useState('2028-10-15');

  async function loadAll() {
    try {
      const [v, c, lr, d] = await Promise.all([
        getAdminVehicles().catch(() => []),
        getAdminChauffeurs().catch(() => []),
        getAdminLeaveRequests().catch(() => []),
        getAdminDefectReports().catch(() => [])
      ]);
      setVehicles(v);
      setChauffeurs(c);
      setLeaveRequests(lr);
      setDefects(d);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to load resources.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateVehicle(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createAdminVehicle({
        registration_plate: newPlate,
        make: newMake,
        model: newModel,
        year: parseInt(newYear, 10),
        colour: newColour,
        seating_capacity: parseInt(newSeats, 10),
        mot_expiry_date: newMotExp,
        insurance_expiry_date: newInsExp,
        phv_licence_expiry_date: newPhvExp,
        phv_licence_number: newPhvNum
      });
      setMessage({ type: 'success', text: `Vehicle ${newPlate} created successfully.` });
      setShowVehicleModal(false);
      setNewPlate('');
      setNewModel('');
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create vehicle.' });
    }
  }

  async function handleCreateChauffeur(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createAdminChauffeur({
        email: cEmail,
        full_name: cName,
        phone: cPhone,
        callsign: cCallsign,
        phv_driver_licence_number: cPhvNum,
        phv_driver_licence_expiry: cPhvExp,
        dvla_driving_licence_number: cDvlaNum,
        dvla_driving_licence_expiry: cDvlaExp,
        dbs_check_expiry: cDbsExp,
        medical_check_expiry: cMedExp
      });
      setMessage({ type: 'success', text: `Chauffeur ${cCallsign} created successfully.` });
      setShowChauffeurModal(false);
      setCEmail('');
      setCName('');
      setCCallsign('');
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create chauffeur.' });
    }
  }

  async function handleReviewLeave(id: string, status: 'approved' | 'rejected') {
    try {
      await reviewAdminLeaveRequest(id, { status, notes: `Reviewed by operations staff.` });
      setMessage({ type: 'success', text: `Leave request ${status}.` });
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to review leave.' });
    }
  }

  async function handleResolveDefect(id: string) {
    try {
      await resolveAdminDefectReport(id, 'Inspection completed and vehicle released.');
      setMessage({ type: 'success', text: 'Defect resolved.' });
      await loadAll();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to resolve defect.' });
    }
  }

  if (loading) {
    return <div style={{ color: '#D7B65D', padding: '40px 0' }}>Loading resource directory...</div>;
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>
            Fleet & Chauffeur Resources
          </h1>
          <p style={{ color: '#9CA3AF', margin: '4px 0 0 0' }}>
            Authorised company physical vehicles, company chauffeurs & regulatory compliance
          </p>
        </div>

        {/* Tab Switcher */}
        <div style={{ display: 'flex', gap: '8px', background: '#12171B', padding: '4px', borderRadius: '8px', border: '1px solid #28313E' }}>
          {[
            { key: 'vehicles', label: `Fleet (${vehicles.length})` },
            { key: 'chauffeurs', label: `Chauffeurs (${chauffeurs.length})` },
            { key: 'leave_defects', label: `Leave & Defects (${leaveRequests.length + defects.length})` }
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: 'none',
                fontSize: '0.85rem',
                cursor: 'pointer',
                background: activeTab === tab.key ? '#D7B65D' : 'transparent',
                color: activeTab === tab.key ? '#0E1217' : '#9CA3AF',
                fontWeight: activeTab === tab.key ? 700 : 500
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '24px',
            background: message.type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
            border: `1px solid ${message.type === 'success' ? '#10B981' : '#EF4444'}`,
            color: message.type === 'success' ? '#6EE7B7' : '#FCA5A5'
          }}
        >
          {message.text}
        </div>
      )}

      {/* TAB 1: FLEET VEHICLES */}
      {activeTab === 'vehicles' && (
        <div style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: 0 }}>Company Physical Vehicles</h2>
            <button
              onClick={() => setShowVehicleModal(true)}
              style={{
                background: '#D7B65D',
                color: '#0E1217',
                padding: '8px 16px',
                borderRadius: '6px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.85rem'
              }}
            >
              + Add Physical Vehicle
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '12px 8px' }}>Registration</th>
                  <th style={{ padding: '12px 8px' }}>Make & Model</th>
                  <th style={{ padding: '12px 8px' }}>Seats</th>
                  <th style={{ padding: '12px 8px' }}>Status</th>
                  <th style={{ padding: '12px 8px' }}>MOT Expiry</th>
                  <th style={{ padding: '12px 8px' }}>Insurance Expiry</th>
                  <th style={{ padding: '12px 8px' }}>PHV Licence</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => {
                  const motExp = new Date(v.mot_expiry_date) < new Date();
                  const insExp = new Date(v.insurance_expiry_date) < new Date();
                  return (
                    <tr key={v.id} style={{ borderBottom: '1px solid #1F2937' }}>
                      <td style={{ padding: '12px 8px', fontWeight: 700, color: '#D7B65D' }}>{v.registration_plate}</td>
                      <td style={{ padding: '12px 8px', color: '#F3F4F6' }}>{v.make} {v.model} ({v.year}, {v.colour})</td>
                      <td style={{ padding: '12px 8px', color: '#E5E7EB' }}>{v.seating_capacity} seats</td>
                      <td style={{ padding: '12px 8px' }}>
                        <span style={{
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: v.operating_status === 'active' ? '#064E3B' : '#7F1D1D',
                          color: v.operating_status === 'active' ? '#34D399' : '#F87171'
                        }}>
                          {v.operating_status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px', color: motExp ? '#EF4444' : '#10B981' }}>{v.mot_expiry_date}</td>
                      <td style={{ padding: '12px 8px', color: insExp ? '#EF4444' : '#10B981' }}>{v.insurance_expiry_date}</td>
                      <td style={{ padding: '12px 8px', color: '#9CA3AF' }}>{v.phv_licence_number}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: COMPANY CHAUFFEURS */}
      {activeTab === 'chauffeurs' && (
        <div style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 style={{ fontSize: '1.2rem', color: '#F3F4F6', margin: 0 }}>Roster of Authorised Company Chauffeurs</h2>
            <button
              onClick={() => setShowChauffeurModal(true)}
              style={{
                background: '#D7B65D',
                color: '#0E1217',
                padding: '8px 16px',
                borderRadius: '6px',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.85rem'
              }}
            >
              + Add Company Chauffeur
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #28313E', color: '#9CA3AF' }}>
                  <th style={{ padding: '12px 8px' }}>Callsign</th>
                  <th style={{ padding: '12px 8px' }}>Name</th>
                  <th style={{ padding: '12px 8px' }}>Contact</th>
                  <th style={{ padding: '12px 8px' }}>Status</th>
                  <th style={{ padding: '12px 8px' }}>PHV Licence Expiry</th>
                  <th style={{ padding: '12px 8px' }}>DVLA Expiry</th>
                  <th style={{ padding: '12px 8px' }}>DBS Expiry</th>
                </tr>
              </thead>
              <tbody>
                {chauffeurs.map((c) => {
                  const phvExp = new Date(c.phv_driver_licence_expiry) < new Date();
                  return (
                    <tr key={c.id} style={{ borderBottom: '1px solid #1F2937' }}>
                      <td style={{ padding: '12px 8px', fontWeight: 800, color: '#D7B65D' }}>{c.callsign}</td>
                      <td style={{ padding: '12px 8px', color: '#F3F4F6' }}>{c.full_name}</td>
                      <td style={{ padding: '12px 8px', color: '#9CA3AF' }}>{c.phone} &bull; {c.email}</td>
                      <td style={{ padding: '12px 8px' }}>
                        <span style={{
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          background: c.employment_status === 'active' ? '#064E3B' : '#7F1D1D',
                          color: c.employment_status === 'active' ? '#34D399' : '#F87171'
                        }}>
                          {c.employment_status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: '12px 8px', color: phvExp ? '#EF4444' : '#10B981' }}>{c.phv_driver_licence_expiry}</td>
                      <td style={{ padding: '12px 8px', color: '#E5E7EB' }}>{c.dvla_driving_licence_expiry}</td>
                      <td style={{ padding: '12px 8px', color: '#E5E7EB' }}>{c.dbs_check_expiry}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LEAVE & DEFECTS */}
      {activeTab === 'leave_defects' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
          {/* Leave Requests Review */}
          <div style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
            <h2 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
              Pending Chauffeur Leave Requests
            </h2>

            {leaveRequests.length === 0 ? (
              <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>No leave requests pending.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {leaveRequests.map((lr) => (
                  <div key={lr.id} style={{ background: '#1A2127', padding: '12px', borderRadius: '6px', border: '1px solid #374151' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: '#D7B65D' }}>{lr.callsign} &ndash; {lr.full_name}</strong>
                      <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>{lr.status.toUpperCase()}</span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#E5E7EB', margin: '4px 0' }}>
                      {lr.start_date} to {lr.end_date} &bull; {lr.reason}
                    </div>

                    {lr.status === 'pending' && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                        <button
                          onClick={() => handleReviewLeave(lr.id, 'approved')}
                          style={{ padding: '4px 10px', background: '#064E3B', color: '#34D399', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700 }}
                        >
                          Approve (Block Calendar)
                        </button>
                        <button
                          onClick={() => handleReviewLeave(lr.id, 'rejected')}
                          style={{ padding: '4px 10px', background: '#7F1D1D', color: '#F87171', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700 }}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Vehicle Defect Reports */}
          <div style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px' }}>
            <h2 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: '0 0 16px 0', borderBottom: '1px solid #28313E', paddingBottom: '10px' }}>
              Reported Vehicle Defects
            </h2>

            {defects.length === 0 ? (
              <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>No open defect reports on file.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {defects.map((df) => (
                  <div key={df.id} style={{ background: '#1A2127', padding: '12px', borderRadius: '6px', border: '1px solid #374151' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: '#38BDF8' }}>{df.registration_plate} ({df.make} {df.model})</strong>
                      <span style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: df.severity === 'critical' ? '#7F1D1D' : '#1F2937',
                        color: df.severity === 'critical' ? '#F87171' : '#FBBF24'
                      }}>
                        {df.severity.toUpperCase()}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.85rem', color: '#E5E7EB', margin: '6px 0' }}>
                      {df.description}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
                      <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>Reported by {df.callsign} &bull; Status: {df.status}</span>
                      {df.status !== 'resolved' && (
                        <button
                          onClick={() => handleResolveDefect(df.id)}
                          style={{ padding: '4px 10px', background: '#D7B65D', color: '#0F1318', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700 }}
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE VEHICLE MODAL */}
      {showVehicleModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '480px' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 16px 0' }}>Add Physical Vehicle to Fleet</h3>
            <form onSubmit={handleCreateVehicle} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Plate</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CC26 VIP"
                    value={newPlate}
                    onChange={(e) => setNewPlate(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Model</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. S-Class S 580e L"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Seats</label>
                  <input
                    type="number"
                    required
                    value={newSeats}
                    onChange={(e) => setNewSeats(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Year</label>
                  <input
                    type="number"
                    required
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Colour</label>
                  <input
                    type="text"
                    required
                    value={newColour}
                    onChange={(e) => setNewColour(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>MOT Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={newMotExp}
                    onChange={(e) => setNewMotExp(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Insurance Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={newInsExp}
                    onChange={(e) => setNewInsExp(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowVehicleModal(false)}
                  style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Save Vehicle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE CHAUFFEUR MODAL */}
      {showChauffeurModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '480px' }}>
            <h3 style={{ color: '#F3F4F6', margin: '0 0 16px 0' }}>Add Company Chauffeur</h3>
            <form onSubmit={handleCreateChauffeur} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Callsign</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CH-04"
                    value={cCallsign}
                    onChange={(e) => setCCallsign(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Charles Sterling"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Email</label>
                  <input
                    type="email"
                    required
                    placeholder="chauffeur@comfortchauffeur.com"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>Phone</label>
                  <input
                    type="text"
                    required
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>PHV Driver Licence</label>
                  <input
                    type="text"
                    required
                    value={cPhvNum}
                    onChange={(e) => setCPhvNum(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>PHV Expiry Date</label>
                  <input
                    type="date"
                    required
                    value={cPhvExp}
                    onChange={(e) => setCPhvExp(e.target.value)}
                    style={{ width: '100%', padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                <button
                  type="button"
                  onClick={() => setShowChauffeurModal(false)}
                  style={{ padding: '8px 16px', background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Save Chauffeur
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
