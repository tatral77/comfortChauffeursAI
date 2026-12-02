'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, PauseCircle, PlayCircle, Ban, Save } from 'lucide-react';
import { getPartner, updatePartner, setPartnerStatus, reviewVehicleLink, setPartnerCoverage, getPartnerChanges } from '@/lib/api';
import PartnerChangeReview from '@/components/admin/PartnerChangeReview';
import PartnerGroupsPanel from '@/components/admin/PartnerGroupsPanel';
import CoverageEditor from '@/components/CoverageEditor';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import { statusTone } from '@/components/admin/PartnersTab';

const FIELDS: Array<{ key: string; label: string; col: string; type?: string }> = [
  { key: 'businessName', label: 'Business name', col: 'business_name' },
  { key: 'tradingName', label: 'Trading name', col: 'trading_name' },
  { key: 'contactName', label: 'Contact name', col: 'contact_name' },
  { key: 'contactEmail', label: 'Contact email', col: 'contact_email', type: 'email' },
  { key: 'contactPhone', label: 'Contact phone', col: 'contact_phone', type: 'tel' },
  { key: 'addressLine1', label: 'Address line 1', col: 'address_line1' },
  { key: 'addressLine2', label: 'Address line 2', col: 'address_line2' },
  { key: 'city', label: 'City', col: 'city' },
  { key: 'postcode', label: 'Postcode', col: 'postcode' },
  { key: 'companyNumber', label: 'Companies House number', col: 'company_number' },
  { key: 'vatNumber', label: 'VAT number', col: 'vat_number' },
  { key: 'tflOperatorLicenceNumber', label: 'TfL operator licence', col: 'tfl_operator_licence_number' },
  { key: 'tflOperatorLicenceExpiry', label: 'Operator licence expiry', col: 'tfl_operator_licence_expiry', type: 'date' }
];

const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : '');
const dmy = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const label = (s: unknown) => String(s || '').replace(/_/g, ' ');
const soon = (v: unknown) => {
  if (!v) return 'neutral';
  const days = Math.round((new Date(String(v)).getTime() - Date.now()) / 86400000);
  return days < 0 ? 'bad' : days <= 30 ? 'warn' : 'good';
};

export default function PartnerDetailPage() {
  const dlg = useDialogs();
  const id = useParams()?.id as string;
  const [data, setData] = useState<any | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [changes, setChanges] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      const r: any = await getPartner(id);
      setData(r);
      setChanges((await getPartnerChanges(id).catch(() => [])) as any[]);
      const f: Record<string, string> = {};
      for (const fd of FIELDS) f[fd.key] = fd.type === 'date' ? d10(r.provider[fd.col]) : r.provider[fd.col] || '';
      setForm(f);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load this partner.');
    }
  }, [id]);

  useEffect(() => { if (id) load(); }, [id, load]);

  if (error) {
    return (
      <div className="pm-wrap">
        <div role="alert" className="pm-error">{error}</div>
        <Link href="/admin/providers" className="btn btn-outline">&larr; Back to Partners</Link>
      </div>
    );
  }
  if (!data) return <LoadingState message="Loading partner..." />;

  const p = data.provider;
  const changed = FIELDS.filter((f) => (f.type === 'date' ? d10(p[f.col]) : p[f.col] || '') !== (form[f.key] || ''));

  const save = async () => {
    setSaving(true);
    try {
      const body: Record<string, string> = {};
      for (const f of changed) body[f.key] = form[f.key] || '';
      await updatePartner(id, body);
      dlg.notify('Partner details saved.', 'success');
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not save.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (status: 'active' | 'suspended' | 'inactive') => {
    let reason: string | undefined;
    if (status === 'active') {
      if (!(await dlg.confirm({ title: 'Reactivate this partner', message: `${p.business_name} can receive work again and will be told by email.`, confirmLabel: 'Reactivate' }))) return;
    } else {
      const r = await dlg.prompt({
        title: status === 'suspended' ? 'Suspend this partner' : 'Deactivate this partner',
        message: `${p.business_name} will stop receiving new job opportunities and will be told the reason by email.${data.openJobs ? ` They have ${data.openJobs} open job(s): these are not removed, so check the Recent jobs list.` : ''}`,
        inputLabel: 'Reason (sent to the partner)',
        required: true,
        minLength: 5,
        confirmLabel: status === 'suspended' ? 'Suspend' : 'Deactivate',
        danger: true
      });
      if (!r) return;
      reason = r;
    }
    try {
      await setPartnerStatus(id, status, reason);
      dlg.notify(status === 'active' ? 'Partner reactivated.' : `Partner ${status}.`, 'success');
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not change the status.', 'error');
    }
  };

  const decideVehicle = async (v: any, decision: 'approve' | 'reject' | 'suspend') => {
    let reason: string | undefined;
    if (decision === 'approve') {
      if (!(await dlg.confirm({ title: `Approve ${v.registration_plate}`, message: 'All required documents are approved and in date. The partner can then be added to supplier groups with this vehicle.', confirmLabel: 'Approve vehicle' }))) return;
    } else {
      const r = await dlg.prompt({
        title: decision === 'reject' ? `Send ${v.registration_plate} back to the partner` : `Suspend ${v.registration_plate}`,
        message: 'The partner sees this reason in their console and by notice.',
        inputLabel: 'Reason',
        required: true,
        minLength: 5,
        confirmLabel: decision === 'reject' ? 'Send back' : 'Suspend',
        danger: decision === 'suspend'
      });
      if (!r) return;
      reason = r;
    }
    try {
      await reviewVehicleLink(v.link_id, decision, reason);
      dlg.notify(decision === 'approve' ? 'Vehicle approved.' : decision === 'reject' ? 'Sent back to the partner.' : 'Vehicle suspended.', 'success');
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not record the decision.', 'error');
    }
  };

  const app = data.application;
  const form0 = app ? (typeof app.form_data === 'string' ? JSON.parse(app.form_data) : app.form_data || {}) : {};

  return (
    <div className="pm-wrap">
      <Link href="/admin/providers" className="pm-back"><ArrowLeft size={16} aria-hidden="true" /> Back to Partners</Link>

      <header className="pm-head">
        <div>
          <h1>{p.business_name}</h1>
          <div className="pm-sub">{p.type === 'company' ? 'Company' : 'Freelance chauffeur'} · joined {dmy(p.created_at)}</div>
        </div>
        <div className="pm-head-actions">
          <span className={`pm-chip pm-${statusTone(p.status)} pm-chip-lg`}>{p.status}</span>
          {p.status !== 'active' && <button type="button" className="btn btn-primary pm-btn" onClick={() => changeStatus('active')}><PlayCircle size={16} aria-hidden="true" /> Reactivate</button>}
          {p.status === 'active' && <button type="button" className="btn btn-outline pm-btn" onClick={() => changeStatus('suspended')}><PauseCircle size={16} aria-hidden="true" /> Suspend</button>}
          {p.status !== 'inactive' && <button type="button" className="btn btn-outline pm-btn pm-danger" onClick={() => changeStatus('inactive')}><Ban size={16} aria-hidden="true" /> Deactivate</button>}
        </div>
      </header>

      {p.status !== 'active' && p.status_reason && (
        <div role="status" className="pm-banner">Reason recorded: {p.status_reason} <span className="pm-sub">({dmy(p.status_changed_at)})</span></div>
      )}
      {data.hold && <div role="alert" className="pm-banner pm-banner-warn">Account on hold: {data.hold.reason}</div>}

      <PartnerChangeReview requests={changes} onChanged={load} />

      <section className="pm-card">
        <div className="pm-card-head">
          <h2>Details</h2>
          <button type="button" className="btn btn-primary pm-btn" disabled={!changed.length || saving} onClick={save}>
            <Save size={16} aria-hidden="true" /> {saving ? 'Saving...' : changed.length ? `Save ${changed.length} change${changed.length > 1 ? 's' : ''}` : 'Saved'}
          </button>
        </div>
        <div className="pm-form">
          {FIELDS.map((f) => (
            <label key={f.key} className="pm-field">
              <span>{f.label}</span>
              <input type={f.type || 'text'} value={form[f.key] ?? ''} onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))} />
            </label>
          ))}
        </div>
      </section>

      <div className="pm-two">
        <section className="pm-card">
          <h2>People with access</h2>
          {data.members.length === 0 ? <p className="pm-empty">No sign-ins linked.</p> : (
            <ul className="pm-list">
              {data.members.map((m: any) => (
                <li key={m.id}><strong>{m.full_name}</strong> <span className="pm-sub">{m.email}{m.phone ? ` · ${m.phone}` : ''}</span><span className="pm-sub"> {label(m.role)} · {m.status}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="pm-card">
          <h2>Application</h2>
          {!app ? <p className="pm-empty">No application on record.</p> : (
            <ul className="pm-list">
              <li>Status: <strong>{label(app.status)}</strong></li>
              <li>Submitted: {dmy(app.submitted_at)}</li>
              <li>Reviewed: {dmy(app.reviewed_at)}{app.reviewed_by_name ? ` by ${app.reviewed_by_name}` : ''}</li>
              {form0.phvDriverLicenceNumber && <li>PHV driver licence: {form0.phvDriverLicenceNumber}{form0.phvDriverLicenceExpiry ? `, expires ${dmy(form0.phvDriverLicenceExpiry)}` : ''}</li>}
              {form0.experienceYears && <li>Experience: {form0.experienceYears} years</li>}
              {Array.isArray(form0.serviceAreas) && form0.serviceAreas.length > 0 && <li>Areas: {form0.serviceAreas.join(', ')}</li>}
            </ul>
          )}
        </section>
      </div>

      <section className="pm-card">
        <h2>Vehicles</h2>
        {data.vehicles.length === 0 ? <p className="pm-empty">No vehicles added yet. The partner cannot join a supplier group until a vehicle is added and approved.</p> : (
          <div className="pm-table-wrap">
            <table className="pm-table">
              <thead><tr><th>Vehicle</th><th>Registration</th><th>Status</th><th>MOT</th><th>Insurance</th><th>PHV licence</th><th>Decision</th></tr></thead>
              <tbody>
                {data.vehicles.map((v: any) => (
                  <tr key={v.link_id}>
                    <td>{v.make} {v.model} {v.year}<div className="pm-sub">{v.category || 'no category'} · {v.colour} · {v.seating_capacity} seats</div></td>
                    <td>{v.registration_plate}</td>
                    <td><span className={`pm-chip pm-${v.link_status === 'approved' ? 'good' : v.link_status === 'suspended' ? 'bad' : 'warn'}`}>{v.link_status === 'pending_compliance' ? 'to review' : v.link_status}</span></td>
                    <td><span className={`pm-date pm-${soon(v.mot_expiry_date)}`}>{dmy(v.mot_expiry_date)}</span></td>
                    <td><span className={`pm-date pm-${soon(v.insurance_expiry_date)}`}>{dmy(v.insurance_expiry_date)}</span></td>
                    <td><span className={`pm-date pm-${soon(v.phv_licence_expiry_date)}`}>{dmy(v.phv_licence_expiry_date)}</span></td>
                    <td>
                      {v.gaps?.length > 0 && v.link_status !== 'approved' && (
                        <ul className="pm-gaps">{v.gaps.map((g: string) => <li key={g}>{g}</li>)}{data.partnerGaps?.map((g: string) => <li key={`p${g}`}>Partner: {g}</li>)}</ul>
                      )}
                      {v.review_note && <div className="pm-sub">Note: {v.review_note}</div>}
                      <div className="pm-vact">
                        {v.link_status !== 'approved' && <button type="button" className="btn btn-primary pm-btn" onClick={() => decideVehicle(v, 'approve')} disabled={(v.gaps?.length || 0) > 0 || (data.partnerGaps?.length || 0) > 0}>Approve</button>}
                        {v.link_status === 'pending_compliance' && <button type="button" className="btn btn-outline pm-btn" onClick={() => decideVehicle(v, 'reject')}>Send back</button>}
                        {v.link_status !== 'suspended' && <button type="button" className="btn btn-outline pm-btn pm-danger" onClick={() => decideVehicle(v, 'suspend')}>Suspend</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pm-card">
        <h2>Documents</h2>
        {data.documents.length === 0 ? <p className="pm-empty">No documents uploaded.</p> : (
          <div className="pm-table-wrap">
            <table className="pm-table">
              <thead><tr><th>Document</th><th>Status</th><th>Expires</th><th>Uploaded</th></tr></thead>
              <tbody>
                {data.documents.map((x: any) => (
                  <tr key={x.id}>
                    <td>{label(x.document_type)}<div className="pm-sub">{x.document_name}{x.vehicle_id ? ' · vehicle' : ''}</div></td>
                    <td><span className={`pm-chip pm-${x.status === 'approved' ? 'good' : x.status === 'rejected' || x.status === 'expired' ? 'bad' : 'warn'}`}>{label(x.status)}</span></td>
                    <td><span className={`pm-date pm-${soon(x.expiry_date)}`}>{dmy(x.expiry_date)}</span></td>
                    <td>{dmy(x.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="pm-sub"><Link href="/admin/providers" className="pm-link">Review documents in Compliance Quarantine</Link></p>
      </section>

      <section className="pm-card">
        <h2>Supplier groups</h2>
        <PartnerGroupsPanel providerId={id} partnerName={p.business_name} canEdit={p.status === 'active'} onChanged={load} />
        {p.status !== 'active' && <p className="pm-sub">Reactivate the partner to change their groups.</p>}
      </section>

      <div className="pm-two">
        <section className="pm-card">
          <h2>Areas covered</h2>
          <CoverageEditor
            areas={data.coverage || []}
            onSave={async (areas) => {
              try {
                await setPartnerCoverage(id, areas);
                dlg.notify('Areas saved.', 'success');
                await load();
              } catch (e: any) {
                dlg.notify(e?.message || 'Could not save the areas.', 'error');
              }
            }}
          />
        </section>
        <section className="pm-card">
          <h2>Recent jobs</h2>
          {data.jobs.length === 0 ? <p className="pm-empty">No jobs yet.</p> : (
            <ul className="pm-list">
              {data.jobs.map((j: any) => (
                <li key={j.job_id}><Link href={`/admin/bookings`} className="pm-link">{j.public_reference}</Link> <span className="pm-sub">{dmy(j.pickup_at)} · {j.is_cancelled ? 'cancelled' : label(j.service_status)}</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="pm-card">
        <h2>History</h2>
        {data.history.length === 0 ? <p className="pm-empty">No staff changes recorded yet.</p> : (
          <ul className="pm-list">
            {data.history.map((h: any, i: number) => (
              <li key={i}>
                <strong>{label(h.action.replace('partner.', ''))}</strong> <span className="pm-sub">{h.actor || 'staff'} · {new Date(h.created_at).toLocaleString('en-GB')}</span>
                {h.metadata?.reason && <div className="pm-sub">Reason: {h.metadata.reason}</div>}
                {h.new_state && <div className="pm-sub">{Object.entries(h.new_state).map(([k, v]) => `${k}: ${h.previous_state?.[k] ?? '-'} → ${v}`).join(' · ')}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
