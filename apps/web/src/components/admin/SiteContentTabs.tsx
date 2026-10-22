'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminSiteValue, AdminTeamMember } from '@comfort-chauffeurs/contracts';
import { checkImageFile } from '@/lib/fleetAdmin';
import {
  createMember,
  createValue,
  deleteMember,
  deleteValue,
  listTeam,
  listValues,
  removeMemberPhoto,
  updateMember,
  updateValue,
  uploadMemberPhoto
} from '@/lib/siteContentAdmin';
import { Area, Check, Grid, Notice, Section, Text, buttonGhost, buttonGold } from './fleetForm';
import { useDialogs } from '@/components/DialogProvider';

type Msg = { type: 'success' | 'error'; text: string } | null;

const pill = (on: boolean): React.CSSProperties => ({
  display: 'inline-block',
  padding: '2px 8px',
  fontSize: '0.72rem',
  fontWeight: 700,
  background: on ? '#064E3B' : '#374151',
  color: on ? '#34D399' : '#D1D5DB'
});
const small: React.CSSProperties = { ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem' };
const card: React.CSSProperties = { background: '#1A2127', border: '1px solid #374151', padding: '14px 16px' };
const formBox: React.CSSProperties = { background: '#1A2127', border: '1px solid #374151', padding: '18px', marginBottom: '18px' };

/* ------------------------------------------------------------------ team */

const blankMember = { name: '', roleTitle: '', bio: '', isPublished: false, sortOrder: '100' };

export function TeamTab() {
  const dlg = useDialogs();
  const [items, setItems] = useState<AdminTeamMember[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState({ ...blankMember });
  const [saving, setSaving] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoFor, setPhotoFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await listTeam());
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = (m?: AdminTeamMember) => {
    setMsg(null);
    setEditing(m ? m.id : 'new');
    setForm(m ? { name: m.name, roleTitle: m.roleTitle || '', bio: m.bio || '', isPublished: m.isPublished, sortOrder: String(m.sortOrder) } : { ...blankMember });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const payload = { name: form.name.trim(), roleTitle: form.roleTitle.trim() || null, bio: form.bio.trim() || null, isPublished: form.isPublished, sortOrder: parseInt(form.sortOrder || '100', 10) };
    try {
      if (editing === 'new') {
        const created = await createMember(payload);
        setEditing(created.id); // keep the form open so a photo can be added next
        setMsg({ type: 'success', text: 'Team member added. You can add a photo now.' });
      } else {
        await updateMember(editing!, payload);
        setEditing(null);
        setMsg({ type: 'success', text: 'Team member saved.' });
      }
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file || !photoFor) return;
    const problem = checkImageFile(file);
    if (problem) return setMsg({ type: 'error', text: problem });
    try {
      await uploadMemberPhoto(photoFor, file);
      setMsg({ type: 'success', text: 'Photo saved.' });
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const current = items.find((i) => i.id === editing);

  return (
    <Section title="Team" hint="People shown on the About page. Add only people who have agreed to be listed. A member is hidden until you publish them; the Team section stays off the page while nobody is published.">
      {msg && <Notice type={msg.type}>{msg.text}</Notice>}
      <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      <div style={{ marginBottom: '16px' }}>
        <button type="button" style={buttonGold} onClick={() => open()}>+ Add team member</button>
      </div>

      {editing && (
        <form onSubmit={save} style={formBox}>
          <h3 style={{ color: '#F3F4F6', margin: '0 0 12px', fontSize: '1.05rem' }}>{editing === 'new' ? 'Add team member' : 'Edit team member'}</h3>
          <Grid>
            <Text label="Name *" required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Text label="Role" maxLength={120} value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} placeholder="e.g. Operations Manager" />
            <Text label="Order" type="number" min="0" max="10000" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} hint="Lower numbers show first." />
          </Grid>
          <Area label="Short biography" maxLength={1000} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
          {editing !== 'new' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '14px 0' }}>
              {current?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={current.photoUrl} alt="" style={{ width: 72, height: 72, objectFit: 'cover', border: '1px solid #374151' }} />
              ) : (
                <div style={{ width: 72, height: 72, background: '#0E1215', border: '1px dashed #4B5563', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B7280', fontSize: '0.7rem' }}>No photo</div>
              )}
              <button type="button" style={small} onClick={() => { setPhotoFor(editing); photoInput.current?.click(); }}>{current?.photoUrl ? 'Replace photo' : 'Add photo'}</button>
              {current?.photoUrl && (
                <button type="button" style={{ ...small, color: '#F87171', borderColor: '#7F1D1D' }} onClick={async () => { try { await removeMemberPhoto(editing); await load(); } catch (err: any) { setMsg({ type: 'error', text: err.message }); } }}>Remove photo</button>
              )}
              <span style={{ fontSize: '0.74rem', color: '#6B7280' }}>JPEG, PNG or WebP, up to 8 MB. Square photos look best. The photo is shown only once the member is published.</span>
            </div>
          )}
          <Check label="Show on the About page" checked={form.isPublished} onChange={(v) => setForm({ ...form, isPublished: v })} />
          <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
            <button type="submit" style={{ ...buttonGold, opacity: saving ? 0.6 : 1 }} disabled={saving}>{saving ? 'Saving...' : editing === 'new' ? 'Add member' : 'Save member'}</button>
            <button type="button" style={buttonGhost} onClick={() => setEditing(null)}>Close</button>
          </div>
        </form>
      )}

      {items.length === 0 && <div style={{ color: '#9CA3AF' }}>No team members yet.</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {items.map((m) => (
          <div key={m.id} style={{ ...card, display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
            {m.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.photoUrl} alt="" style={{ width: 56, height: 56, objectFit: 'cover' }} />
            ) : (
              <div style={{ width: 56, height: 56, background: '#0E1215' }} />
            )}
            <div style={{ flex: '1 1 220px' }}>
              <strong style={{ color: '#F3F4F6' }}>{m.name}</strong>
              {m.roleTitle && <span style={{ color: '#9CA3AF' }}> &middot; {m.roleTitle}</span>}
              {m.bio && <div style={{ color: '#9CA3AF', fontSize: '0.82rem', marginTop: '2px' }}>{m.bio.slice(0, 120)}{m.bio.length > 120 ? '...' : ''}</div>}
            </div>
            <span style={pill(m.isPublished)}>{m.isPublished ? 'PUBLISHED' : 'DRAFT'}</span>
            <button type="button" style={{ ...small, color: '#D7B65D', borderColor: '#D7B65D' }} onClick={async () => { try { await updateMember(m.id, { isPublished: !m.isPublished }); await load(); } catch (err: any) { setMsg({ type: 'error', text: err.message }); } }}>
              {m.isPublished ? 'Hide' : 'Publish'}
            </button>
            <button type="button" style={small} onClick={() => open(m)}>Edit</button>
            <button type="button" style={{ ...small, color: '#F87171', borderColor: '#7F1D1D' }} onClick={async () => { if (!(await dlg.confirm({ title: 'Delete team member', message: `Delete ${m.name}?`, confirmLabel: 'Delete', danger: true }))) return; try { await deleteMember(m.id); await load(); } catch (err: any) { setMsg({ type: 'error', text: err.message }); } }}>Delete</button>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ values */

const blankValue = { title: '', body: '', isPublished: false, sortOrder: '100' };

export function ValuesTab() {
  const dlg = useDialogs();
  const [items, setItems] = useState<AdminSiteValue[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState({ ...blankValue });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listValues());
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = (v?: AdminSiteValue) => {
    setMsg(null);
    setEditing(v ? v.id : 'new');
    setForm(v ? { title: v.title, body: v.body, isPublished: v.isPublished, sortOrder: String(v.sortOrder) } : { ...blankValue });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const payload = { title: form.title.trim(), body: form.body.trim(), isPublished: form.isPublished, sortOrder: parseInt(form.sortOrder || '100', 10) };
    try {
      if (editing === 'new') await createValue(payload);
      else await updateValue(editing!, payload);
      setEditing(null);
      setMsg({ type: 'success', text: 'Saved.' });
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="Values" hint="Short statements about how you work, shown as cards on the About page. State only what is true of the business today. The section stays off the page while nothing is published.">
      {msg && <Notice type={msg.type}>{msg.text}</Notice>}
      <div style={{ marginBottom: '16px' }}>
        <button type="button" style={buttonGold} onClick={() => open()}>+ Add value</button>
      </div>

      {editing && (
        <form onSubmit={save} style={formBox}>
          <h3 style={{ color: '#F3F4F6', margin: '0 0 12px', fontSize: '1.05rem' }}>{editing === 'new' ? 'Add value' : 'Edit value'}</h3>
          <Grid cols={2}>
            <Text label="Title *" required maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Punctuality" />
            <Text label="Order" type="number" min="0" max="10000" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
          </Grid>
          <Area label="Description *" required maxLength={400} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          <Check label="Show on the About page" checked={form.isPublished} onChange={(v) => setForm({ ...form, isPublished: v })} />
          <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
            <button type="submit" style={{ ...buttonGold, opacity: saving ? 0.6 : 1 }} disabled={saving}>{saving ? 'Saving...' : 'Save value'}</button>
            <button type="button" style={buttonGhost} onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}

      {items.length === 0 && <div style={{ color: '#9CA3AF' }}>No values yet.</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {items.map((v) => (
          <div key={v.id} style={{ ...card, display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 260px' }}>
              <strong style={{ color: '#F3F4F6' }}>{v.title}</strong>
              <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: '2px' }}>{v.body}</div>
            </div>
            <span style={pill(v.isPublished)}>{v.isPublished ? 'PUBLISHED' : 'DRAFT'}</span>
            <button type="button" style={{ ...small, color: '#D7B65D', borderColor: '#D7B65D' }} onClick={async () => { try { await updateValue(v.id, { isPublished: !v.isPublished }); await load(); } catch (err: any) { setMsg({ type: 'error', text: err.message }); } }}>
              {v.isPublished ? 'Hide' : 'Publish'}
            </button>
            <button type="button" style={small} onClick={() => open(v)}>Edit</button>
            <button type="button" style={{ ...small, color: '#F87171', borderColor: '#7F1D1D' }} onClick={async () => { if (!(await dlg.confirm({ title: 'Delete this value', message: `Delete "${v.title}"?`, confirmLabel: 'Delete', danger: true }))) return; try { await deleteValue(v.id); await load(); } catch (err: any) { setMsg({ type: 'error', text: err.message }); } }}>Delete</button>
          </div>
        ))}
      </div>
    </Section>
  );
}
