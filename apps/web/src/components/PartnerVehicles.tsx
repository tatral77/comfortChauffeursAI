'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Car, Plus, Pencil, Trash2, Upload, CheckCircle2, Clock, AlertTriangle, X } from 'lucide-react';
import { createSupplierVehicle, DOCUMENT_ACCEPT, getSupplierCoverage, getSupplierEligibility, setSupplierCoverage, getSupplierVehicleMeta, getSupplierVehicles, removeSupplierVehicle, updateSupplierVehicle, uploadComplianceDocument } from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';
import CoverageEditor from '@/components/CoverageEditor';

const EMPTY = { category: '', make: '', model: '', year: String(new Date().getFullYear()), colour: '', registrationPlate: '', seatingCapacity: '4', largeLuggageCapacity: '2', cabinLuggageCapacity: '2', motExpiryDate: '', insuranceExpiryDate: '', phvLicenceNumber: '', phvLicenceExpiryDate: '', notes: '' };
type FormState = typeof EMPTY;

const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : '');
const dmy = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const dateTone = (v: unknown) => {
  if (!v) return 'neutral';
  const days = Math.round((new Date(String(v)).getTime() - Date.now()) / 86400000);
  return days < 0 ? 'bad' : days <= 30 ? 'warn' : 'good';
};

const STATUS: Record<string, { text: string; tone: string; help: string }> = {
  approved: { text: 'Approved', tone: 'good', help: 'You can be added to supplier groups with this vehicle.' },
  pending_compliance: { text: 'With our team', tone: 'warn', help: 'We check the details and the four documents, then approve it.' },
  rejected: { text: 'Needs attention', tone: 'bad', help: 'Fix what the note says and save: it goes back to our team.' },
  suspended: { text: 'Suspended', tone: 'bad', help: 'Contact us about this vehicle.' }
};

/** "My vehicles" for a freelance chauffeur: add a vehicle, upload its four documents and follow our approval. */
export default function PartnerVehicles() {
  const dlg = useDialogs();
  const [meta, setMeta] = useState<any | null>(null);
  const [elig, setElig] = useState<any[]>([]);
  const [coverage, setCoverage] = useState<any[]>([]);
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; form: FormState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [upload, setUpload] = useState<{ vehicleId: string; type: string; label: string; file: File | null; expiry: string; busy: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, l, e, c] = await Promise.all([getSupplierVehicleMeta(), getSupplierVehicles(), getSupplierEligibility().catch(() => []), getSupplierCoverage().catch(() => [])]);
      setMeta(m);
      setData(l);
      setElig(e as any[]);
      setCoverage(c as any[]);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load your vehicles.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error && !data) return <div role="alert" className="pm-error">{error}</div>;
  if (!meta || !data) return <LoadingState message="Loading your vehicles..." />;

  const openForm = (v?: any) =>
    setEditing({
      id: v?.id || null,
      form: v
        ? { category: v.category || '', make: v.make, model: v.model, year: String(v.year), colour: v.colour, registrationPlate: v.registration_plate, seatingCapacity: String(v.seating_capacity), largeLuggageCapacity: String(v.large_luggage_capacity), cabinLuggageCapacity: String(v.cabin_luggage_capacity), motExpiryDate: d10(v.mot_expiry_date), insuranceExpiryDate: d10(v.insurance_expiry_date), phvLicenceNumber: v.phv_licence_number || '', phvLicenceExpiryDate: d10(v.phv_licence_expiry_date), notes: v.notes || '' }
        : { ...EMPTY, category: meta.categories[0] || '' }
    });

  const save = async () => {
    if (!editing) return;
    if (editing.id) {
      const vehicle = data.vehicles.find((v: any) => v.id === editing.id);
      if (vehicle?.link_status === 'approved' && !(await dlg.confirm({ title: 'Change an approved vehicle?', message: 'Our team will need to approve this vehicle again before it counts toward supplier groups.', confirmLabel: 'Save and resubmit' }))) return;
    }
    setSaving(true);
    try {
      const body = { ...editing.form, year: Number(editing.form.year), seatingCapacity: Number(editing.form.seatingCapacity), largeLuggageCapacity: Number(editing.form.largeLuggageCapacity), cabinLuggageCapacity: Number(editing.form.cabinLuggageCapacity) };
      if (editing.id) await updateSupplierVehicle(editing.id, body);
      else await createSupplierVehicle(body);
      dlg.notify(editing.id ? 'Vehicle saved. Our team will check it.' : 'Vehicle added. Now upload its documents.', 'success');
      setEditing(null);
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not save the vehicle.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (v: any) => {
    if (!(await dlg.confirm({ title: 'Remove this vehicle', message: `${v.registration_plate} is removed from your list and from any supplier group.`, confirmLabel: 'Remove', danger: true }))) return;
    try {
      await removeSupplierVehicle(v.id);
      dlg.notify('Vehicle removed.', 'success');
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not remove it.', 'error');
    }
  };

  const doUpload = async () => {
    if (!upload || !upload.file) { dlg.notify('Choose a PDF, JPEG or PNG file (max 10 MB).', 'error'); return; }
    if (!upload.expiry && ['mot_certificate', 'hire_and_reward_insurance', 'phv_vehicle_licence'].includes(upload.type)) { dlg.notify('Enter the expiry date shown on the document.', 'error'); return; }
    setUpload({ ...upload, busy: true });
    try {
      await uploadComplianceDocument({ documentType: upload.type, documentName: `${upload.label} ${upload.file.name}`.slice(0, 150), file: upload.file, expiryDate: upload.expiry || undefined, vehicleId: upload.vehicleId });
      dlg.notify(`${upload.label} uploaded. Our team will review it.`, 'success');
      setUpload(null);
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Upload failed.', 'error');
      setUpload({ ...upload, busy: false });
    }
  };

  const set = (k: keyof FormState, v: string) => setEditing((e) => (e ? { ...e, form: { ...e.form, [k]: v } } : e));
  const f = editing?.form;
  const providerOk = data.providerStatus === 'active';

  return (
    <div className="pm-wrap">
      <header className="pm-head">
        <div>
          <h1>My Vehicles</h1>
          <div className="pm-sub">Add your vehicle and its documents. Once our team approves it you can be added to supplier groups and receive jobs.</div>
        </div>
        {providerOk && !editing && <button type="button" className="btn btn-primary pm-btn" onClick={() => openForm()}><Plus size={16} aria-hidden="true" /> Add a vehicle</button>}
      </header>

      {!providerOk && <div role="alert" className="pm-banner pm-banner-warn">Your account is {data.providerStatus}, so vehicles cannot be added or changed. Please contact us.</div>}

      {data.partnerGaps.length > 0 && (
        <div className="pm-banner pm-banner-warn">
          <strong>Your own documents are needed first:</strong> {data.partnerGaps.join('; ')}. <Link href="/external-chauffeur/documents" className="pm-link">Upload them here</Link>.
        </div>
      )}
      <div className="pm-banner">Every change to a vehicle needs our approval again. Each vehicle needs four approved, in-date documents: {meta.vehicleDocuments.map((d: any) => d.label).join(', ')}.</div>

      {editing && f && (
        <section className="pm-card" aria-label={editing.id ? 'Edit vehicle' : 'Add a vehicle'}>
          <div className="pm-card-head">
            <h2>{editing.id ? 'Edit vehicle' : 'Add a vehicle'}</h2>
            <button type="button" className="icon-btn" aria-label="Close the form" onClick={() => setEditing(null)}><X size={16} aria-hidden="true" /></button>
          </div>
          <div className="pm-form">
            <label className="pm-field"><span>Vehicle type *</span>
              <select value={f.category} onChange={(e) => set('category', e.target.value)}>{meta.categories.map((c: string) => <option key={c} value={c}>{c}</option>)}</select>
            </label>
            <label className="pm-field"><span>Make *</span><input value={f.make} onChange={(e) => set('make', e.target.value)} placeholder="e.g. Mercedes-Benz" /></label>
            <label className="pm-field"><span>Model *</span><input value={f.model} onChange={(e) => set('model', e.target.value)} placeholder="e.g. S-Class" /></label>
            <label className="pm-field"><span>Year *</span><input type="number" value={f.year} onChange={(e) => set('year', e.target.value)} /></label>
            <label className="pm-field"><span>Colour *</span><input value={f.colour} onChange={(e) => set('colour', e.target.value)} /></label>
            <label className="pm-field"><span>Registration *</span><input value={f.registrationPlate} onChange={(e) => set('registrationPlate', e.target.value.toUpperCase())} placeholder="AB12 CDE" /></label>
            <label className="pm-field"><span>Passenger seats *</span><input type="number" min={1} max={16} value={f.seatingCapacity} onChange={(e) => set('seatingCapacity', e.target.value)} /></label>
            <label className="pm-field"><span>Large suitcases</span><input type="number" min={0} max={10} value={f.largeLuggageCapacity} onChange={(e) => set('largeLuggageCapacity', e.target.value)} /></label>
            <label className="pm-field"><span>Cabin bags</span><input type="number" min={0} max={10} value={f.cabinLuggageCapacity} onChange={(e) => set('cabinLuggageCapacity', e.target.value)} /></label>
            <label className="pm-field"><span>MOT expiry *</span><input type="date" value={f.motExpiryDate} onChange={(e) => set('motExpiryDate', e.target.value)} /></label>
            <label className="pm-field"><span>Insurance expiry *</span><input type="date" value={f.insuranceExpiryDate} onChange={(e) => set('insuranceExpiryDate', e.target.value)} /></label>
            <label className="pm-field"><span>PHV vehicle licence number *</span><input value={f.phvLicenceNumber} onChange={(e) => set('phvLicenceNumber', e.target.value)} /></label>
            <label className="pm-field"><span>PHV vehicle licence expiry *</span><input type="date" value={f.phvLicenceExpiryDate} onChange={(e) => set('phvLicenceExpiryDate', e.target.value)} /></label>
            <label className="pm-field" style={{ gridColumn: '1 / -1' }}><span>Notes for our team (optional)</span><input value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={500} /></label>
          </div>
          <div className="pm-actions">
            <button type="button" className="btn btn-outline pm-btn" onClick={() => setEditing(null)}>Cancel</button>
            <button type="button" className="btn btn-primary pm-btn" disabled={saving} onClick={save}>{saving ? 'Saving...' : editing.id ? 'Save changes' : 'Add vehicle'}</button>
          </div>
        </section>
      )}

      <section className="pm-card">
        <h2>Supplier groups</h2>
        <p className="pm-sub">Groups are how we offer you jobs. You can be added to a group once an approved vehicle of yours fits it.</p>
        {elig.length > 0 && elig.every((g: any) => g.status === 'none' && !g.eligible && g.reasons.length === 1 && /No approved/.test(g.reasons[0])) ? (
          <>
            <div className="pm-banner pm-banner-warn">Once a vehicle of yours is approved you can be added to these groups: {elig.map((g: any) => g.name).join(', ')}.</div>
          </>
        ) : elig.length === 0 ? <p className="pm-empty">There are no groups yet.</p> : (
          <ul className="pm-list">
            {elig.map((g: any) => (
              <li key={g.name}>
                <strong>{g.name}</strong>{' '}
                {g.status === 'member' ? <span className="pm-chip pm-good">You are in this group</span> : g.status === 'pending' ? <span className="pm-chip pm-warn">Waiting for approval</span> : g.eligible ? <span className="pm-chip pm-gold">You qualify: our team will add you</span> : <span className="pm-chip pm-bad">Not yet</span>}
                <div className="pm-sub">{[g.vehicleCategory, g.serviceArea].filter(Boolean).join(' · ') || 'Any vehicle'}</div>
                {g.status === 'none' && !g.eligible && g.reasons.length > 0 && <ul className="pm-gaps">{g.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pm-card">
        <h2>Areas you cover</h2>
        <CoverageEditor
          areas={coverage}
          onSave={async (areas) => {
            try {
              await setSupplierCoverage(areas);
              dlg.notify('Areas saved.', 'success');
              await load();
            } catch (e: any) {
              dlg.notify(e?.message || 'Could not save the areas.', 'error');
            }
          }}
        />
      </section>

      {data.vehicles.length === 0 && !editing && (
        <section className="pm-card pm-center">
          <Car size={34} aria-hidden="true" />
          <p className="pm-empty">You have not added a vehicle yet. Add one to start joining supplier groups.</p>
        </section>
      )}

      {data.vehicles.map((v: any) => {
        const st = STATUS[v.link_status] || STATUS.pending_compliance;
        return (
          <section key={v.id} className="pm-card">
            <div className="pm-card-head">
              <div>
                <h2>{v.make} {v.model} {v.year} <span className="pm-plate">{v.registration_plate}</span></h2>
                <div className="pm-sub">{v.category || 'No type'} · {v.colour} · {v.seating_capacity} seats</div>
              </div>
              <span className={`pm-chip pm-${st.tone} pm-chip-lg`}>{st.text}</span>
            </div>
            <p className="pm-sub">{st.help}</p>
            {v.review_note && <div role="status" className="pm-banner pm-banner-warn">Note from our team: {v.review_note}</div>}

            <div className="pm-dates">
              <span>MOT <b className={`pm-date pm-${dateTone(v.mot_expiry_date)}`}>{dmy(v.mot_expiry_date)}</b></span>
              <span>Insurance <b className={`pm-date pm-${dateTone(v.insurance_expiry_date)}`}>{dmy(v.insurance_expiry_date)}</b></span>
              <span>PHV licence <b className={`pm-date pm-${dateTone(v.phv_licence_expiry_date)}`}>{dmy(v.phv_licence_expiry_date)}</b></span>
            </div>

            <h3 className="pm-h3">Documents</h3>
            <ul className="pm-docs">
              {meta.vehicleDocuments.map((dt: any) => {
                const gap = v.gaps.find((g: string) => g.startsWith(dt.label));
                const latest = v.documents.find((x: any) => x.document_type === dt.type);
                const ok = !gap;
                const waiting = !!gap && /waiting/.test(gap);
                return (
                  <li key={dt.type}>
                    <span className="pm-doc-ico">{ok ? <CheckCircle2 size={18} color="#1d6b46" aria-hidden="true" /> : waiting ? <Clock size={18} color="#a8620c" aria-hidden="true" /> : <AlertTriangle size={18} color="#b3372b" aria-hidden="true" />}</span>
                    <span className="pm-doc-text"><strong>{dt.label}</strong><span className="pm-sub">{ok ? `Approved${latest?.expiry_date ? `, expires ${dmy(latest.expiry_date)}` : ''}` : gap!.replace(`${dt.label}: `, '')}</span></span>
                    {!ok && !waiting && providerOk && (
                      <button type="button" className="btn btn-outline pm-btn" onClick={() => setUpload({ vehicleId: v.id, type: dt.type, label: dt.label, file: null, expiry: '', busy: false })}><Upload size={14} aria-hidden="true" /> Upload</button>
                    )}
                    {ok && providerOk && (
                      <button type="button" className="pm-link-btn" onClick={() => setUpload({ vehicleId: v.id, type: dt.type, label: dt.label, file: null, expiry: '', busy: false })}>Replace</button>
                    )}
                  </li>
                );
              })}
            </ul>

            {upload && upload.vehicleId === v.id && (
              <div className="pm-upload" role="group" aria-label={`Upload ${upload.label}`}>
                <strong>Upload {upload.label}</strong>
                <input type="file" accept={DOCUMENT_ACCEPT} onChange={(e) => setUpload({ ...upload, file: e.target.files?.[0] || null })} />
                {['mot_certificate', 'hire_and_reward_insurance', 'phv_vehicle_licence'].includes(upload.type) && (
                  <label className="pm-field"><span>Expiry date shown on the document *</span><input type="date" value={upload.expiry} onChange={(e) => setUpload({ ...upload, expiry: e.target.value })} /></label>
                )}
                <div className="pm-actions">
                  <button type="button" className="btn btn-outline pm-btn" onClick={() => setUpload(null)}>Cancel</button>
                  <button type="button" className="btn btn-primary pm-btn" disabled={upload.busy} onClick={doUpload}>{upload.busy ? 'Uploading...' : 'Upload'}</button>
                </div>
              </div>
            )}

            {providerOk && (
              <div className="pm-actions">
                <button type="button" className="btn btn-outline pm-btn" onClick={() => openForm(v)}><Pencil size={14} aria-hidden="true" /> Edit</button>
                <button type="button" className="btn btn-outline pm-btn pm-danger" onClick={() => remove(v)}><Trash2 size={14} aria-hidden="true" /> Remove</button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
