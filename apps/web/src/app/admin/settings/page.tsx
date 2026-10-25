'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(`/api/proxy/${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = json?.error?.message ?? json?.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || 'Could not complete that.');
  }
  return json;
}

type Field = { name: string; label: string; hint?: string; type: 'number' | 'boolean' | 'choice'; unit?: string; money?: boolean; nullable?: boolean; min?: number; max?: number; choices?: Array<{ value: string; label: string }>; default: any };
type Group = { key: string; title: string; description: string; fields: Field[]; values: Record<string, any> };

const toShown = (f: Field, v: any) => (f.type === 'number' ? (v === null || v === undefined ? '' : f.money ? String(Number(v) / 100) : String(v)) : v);
const toSent = (f: Field, v: any) => {
  if (f.type !== 'number') return v;
  if (v === '' || v === null) return f.nullable ? null : NaN;
  return f.money ? Math.round(Number(v) * 100) : Number(v);
};

function GroupCard({ group, onSaved }: { group: Group; onSaved: () => void }) {
  const dlg = useDialogs();
  const initial = () => Object.fromEntries(group.fields.map((f) => [f.name, toShown(f, group.values[f.name])]));
  const [form, setForm] = useState<Record<string, any>>(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setForm(initial()), [group]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = group.fields.filter((f) => String(form[f.name] ?? '') !== String(toShown(f, group.values[f.name]) ?? ''));

  const save = async () => {
    setBusy(true);
    try {
      const body: Record<string, any> = {};
      for (const f of changed) body[f.name] = toSent(f, form[f.name]);
      await api('POST', `admin/settings/${group.key}`, { value: body });
      dlg.notify(`${group.title} saved.`, 'success');
      onSaved();
    } catch (e: any) {
      dlg.notify(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pm-card" aria-label={group.title}>
      <div className="pm-card-head">
        <div>
          <h2>{group.title}</h2>
          <div className="pm-sub">{group.description}</div>
        </div>
        <button type="button" className="btn btn-primary pm-btn" disabled={!changed.length || busy} onClick={save}>
          <Save size={16} aria-hidden="true" /> {busy ? 'Saving...' : changed.length ? `Save ${changed.length} change${changed.length > 1 ? 's' : ''}` : 'Saved'}
        </button>
      </div>
      <div className="pm-form">
        {group.fields.map((f) => (
          <label key={f.name} className="pm-field" style={f.type === 'boolean' ? { flexDirection: 'row', alignItems: 'center', gap: 10 } : undefined}>
            {f.type === 'boolean' ? (
              <>
                <input type="checkbox" checked={!!form[f.name]} onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.checked }))} />
                <span>{f.label}</span>
              </>
            ) : (
              <>
                <span>{f.label}{f.unit ? ` (${f.unit})` : ''}</span>
                {f.type === 'choice' ? (
                  <select value={form[f.name] ?? ''} onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}>
                    {f.choices!.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                ) : (
                  <input type="number" inputMode="decimal" step={f.money ? '0.01' : '1'} min={f.min !== undefined ? (f.money ? f.min / 100 : f.min) : undefined} max={f.max !== undefined ? (f.money ? f.max / 100 : f.max) : undefined} value={form[f.name] ?? ''} onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))} />
                )}
                {f.hint && <span className="pm-sub">{f.hint}</span>}
              </>
            )}
          </label>
        ))}
      </div>
    </section>
  );
}

function Switches() {
  const dlg = useDialogs();
  const [data, setData] = useState<{ enforced: boolean; flags: Array<{ key: string; enabled: boolean; description: string }> } | null>(null);
  const load = useCallback(() => api('GET', 'admin/feature-flags').then(setData).catch(() => setData({ enforced: false, flags: [] })), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return <LoadingState message="Loading feature switches..." />;

  const toggle = async (flag: { key: string; enabled: boolean; description: string }) => {
    const reason = await dlg.prompt({
      title: `${flag.enabled ? 'Switch off' : 'Switch on'}: ${flag.key}`,
      message: flag.description,
      inputLabel: 'Reason (recorded in the audit log)',
      required: true,
      minLength: 5,
      confirmLabel: flag.enabled ? 'Switch off' : 'Switch on'
    });
    if (reason === null) return;
    try {
      await api('PUT', `admin/feature-flags/${flag.key}`, { enabled: !flag.enabled, reason });
      dlg.notify('Saved.', 'success');
      load();
    } catch (e: any) {
      dlg.notify(e.message, 'error');
    }
  };

  return (
    <section className="pm-card" aria-label="Feature switches">
      <h2>Feature switches</h2>
      <div className={`pm-banner${data.enforced ? '' : ' pm-banner-warn'}`} role="status">
        {data.enforced
          ? 'Switches are being enforced: a feature that is off is unavailable to everyone.'
          : 'Switches are not being enforced on this server, so every feature is available whatever is set here. Enforcement is turned on in the server settings at go-live.'}
      </div>
      <ul className="pm-requests">
        {data.flags.map((f) => (
          <li key={f.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <strong>{f.key}</strong>
              <div className="pm-sub">{f.description}</div>
            </div>
            <button type="button" className={`btn pm-btn ${f.enabled ? 'btn-primary' : 'btn-outline'}`} aria-pressed={f.enabled} onClick={() => toggle(f)}>
              {f.enabled ? 'On' : 'Off'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AdminSettingsPage() {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', 'admin/settings/definitions').then((g) => { setGroups(g); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="pm-wrap">
      <header className="pm-head">
        <div>
          <h1>Settings</h1>
          <div className="pm-sub">Business rules used across bookings, dispatch, payments and messaging. Every change is recorded in the audit log.</div>
        </div>
      </header>
      {error && <div role="alert" className="pm-error">{error}</div>}
      {!groups && !error && <LoadingState message="Loading settings..." />}
      {groups?.map((g) => <GroupCard key={g.key} group={g} onSaved={load} />)}
      <Switches />
    </div>
  );
}
