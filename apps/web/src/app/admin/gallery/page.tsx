'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { Notice, Section, Text, buttonGhost, buttonGold } from '@/components/admin/fleetForm';
import { checkImageFile } from '@/lib/fleetAdmin';
import {
  addGalleryPhoto,
  deleteGalleryPhoto,
  listGallery,
  moveGalleryPhoto,
  updateGalleryPhoto,
  type AdminGalleryItem
} from '@/lib/siteContentAdmin';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

type Msg = { type: 'success' | 'error'; text: string } | null;

const small: React.CSSProperties = { ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 };
const formBox: React.CSSProperties = { background: '#1A2127', border: '1px solid #374151', padding: '18px', marginBottom: '18px' };
const pill = (on: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '2px 8px', fontSize: '0.72rem', fontWeight: 700,
  background: on ? '#064E3B' : '#374151', color: on ? '#34D399' : '#D1D5DB'
});

const SUGGESTED = ['Airport Transfers', 'Vehicles', 'Chauffeurs', 'Interiors', 'Executive Travel', 'Events & Estates'];

export default function AdminGalleryPage() {
  const dlg = useDialogs();
  const [items, setItems] = useState<AdminGalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<Msg>(null);
  const [filter, setFilter] = useState('All');
  const [busy, setBusy] = useState<string | null>(null);

  // Add form
  const [adding, setAdding] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', category: '', alt: '' });
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Edit form (details of one photo)
  const [editId, setEditId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ title: '', category: '', alt: '' });

  const load = useCallback(async () => {
    try {
      setItems(await listGallery());
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const categories = Array.from(new Set([...SUGGESTED, ...items.map((i) => i.category)])).sort();
  const shownCategories = ['All', ...Array.from(new Set(items.map((i) => i.category)))];
  const shown = filter === 'All' ? items : items.filter((i) => i.category === filter);
  // Moving only makes sense in the full list: the order is for the whole gallery.
  const canMove = filter === 'All';

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    const problem = checkImageFile(f);
    if (problem) { setMsg({ type: 'error', text: problem }); return; }
    setMsg(null);
    setFile(f);
    if (!form.title) setForm((p) => ({ ...p, title: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() }));
  };

  const resetAdd = () => { setAdding(false); setFile(null); setForm({ title: '', category: '', alt: '' }); if (fileInput.current) fileInput.current.value = ''; };

  const save = async () => {
    if (!file) { setMsg({ type: 'error', text: 'Choose a photo first.' }); return; }
    if (!form.title.trim()) { setMsg({ type: 'error', text: 'Give the photo a title.' }); return; }
    if (!form.category.trim()) { setMsg({ type: 'error', text: 'Choose or type a category.' }); return; }
    setSaving(true);
    setMsg(null);
    try {
      await addGalleryPhoto(file, { title: form.title.trim(), category: form.category.trim(), alt: form.alt.trim() });
      resetAdd();
      await load();
      setMsg({ type: 'success', text: 'Photo added to the end of the gallery.' });
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const run = async (id: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(id);
    setMsg(null);
    try {
      await fn();
      await load();
      if (ok) setMsg({ type: 'success', text: ok });
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const startEdit = (i: AdminGalleryItem) => { setEditId(i.id); setEdit({ title: i.title, category: i.category, alt: i.alt }); };

  if (loading) return <LoadingState message="Loading the gallery..." />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-serif)', color: '#F3F4F6', margin: 0 }}>Gallery</h1>
          <p style={{ color: '#9CA3AF', margin: '4px 0 0 0', maxWidth: 640 }}>
            The photos on the public Gallery page. Add new ones, change their titles and categories, put them in order, or hide or remove any photo. Changes show on the website within a minute.
          </p>
        </div>
        {!adding && (
          <button type="button" style={{ ...buttonGold, display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => { setAdding(true); setMsg(null); }}>
            <Plus size={16} /> Add photo
          </button>
        )}
      </div>

      {msg && <Notice type={msg.type}>{msg.text}</Notice>}

      {adding && (
        <Section title="Add a photo" hint="JPEG, PNG or WebP, up to 8 MB. Landscape photos at least 1200 pixels wide look best.">
          <div style={formBox}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 18 }}>
              <div>
                <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={(e) => pick(e.target.files?.[0])} />
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  aria-label="Choose a photo"
                  style={{ width: '100%', aspectRatio: '4 / 3', border: '2px dashed #4B5563', background: '#12171B', color: '#9CA3AF', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 8, padding: 0, overflow: 'hidden' }}
                >
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="Preview of the chosen photo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <><Upload size={28} /><span>Choose a photo</span></>
                  )}
                </button>
                {file && <div style={{ color: '#9CA3AF', fontSize: '0.78rem', marginTop: 6 }}>{file.name} ({(file.size / 1024 / 1024).toFixed(1)} MB). Click the picture to change it.</div>}
              </div>
              <div>
                <Text label="Title *" value={form.title} maxLength={160} onChange={(e) => setForm({ ...form, title: e.target.value })} hint="Shown under the photo on the Gallery page." />
                <Text label="Category *" list="gallery-categories" value={form.category} maxLength={80} onChange={(e) => setForm({ ...form, category: e.target.value })} hint="Pick one or type a new one. Each category gets its own filter button." />
                <datalist id="gallery-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
                <Text label="Description for screen readers" value={form.alt} maxLength={300} onChange={(e) => setForm({ ...form, alt: e.target.value })} hint="Optional. Describe what the photo shows. The title is used if you leave it empty." />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button type="button" style={buttonGold} disabled={saving} onClick={save}>{saving ? 'Uploading...' : 'Add to gallery'}</button>
              <button type="button" style={buttonGhost} disabled={saving} onClick={resetAdd}>Cancel</button>
            </div>
          </div>
        </Section>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
        {shownCategories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            aria-pressed={filter === c}
            style={{ ...small, background: filter === c ? '#D7B65D' : 'transparent', color: filter === c ? '#192026' : '#D1D5DB', borderColor: filter === c ? '#D7B65D' : '#4B5563', fontWeight: filter === c ? 700 : 500 }}
          >
            {c}{c === 'All' ? ` (${items.length})` : ` (${items.filter((i) => i.category === c).length})`}
          </button>
        ))}
      </div>
      {!canMove && <p style={{ color: '#9CA3AF', fontSize: '0.8rem', margin: '0 0 12px 0' }}>Choose “All” to change the order of the photos.</p>}

      {shown.length === 0 && <p style={{ color: '#9CA3AF' }}>No photos yet. Use “Add photo” to upload the first one.</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: 16 }}>
        {shown.map((i) => {
          const position = items.findIndex((x) => x.id === i.id);
          const editing = editId === i.id;
          return (
            <div key={i.id} style={{ background: '#1A2127', border: '1px solid #374151', display: 'flex', flexDirection: 'column', opacity: i.isPublished ? 1 : 0.7 }}>
              <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#0E1215' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={i.image} alt={i.alt} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                <span style={{ ...pill(i.isPublished), position: 'absolute', top: 8, left: 8 }}>{i.isPublished ? 'Visible' : 'Hidden'}</span>
                <span style={{ position: 'absolute', top: 8, right: 8, background: 'rgba(0,0,0,0.6)', color: '#FFF', fontSize: '0.72rem', padding: '2px 8px' }}>#{position + 1}</span>
              </div>
              <div style={{ padding: 12, display: 'grid', gap: 8, flex: 1 }}>
                {editing ? (
                  <>
                    <Text label="Title" value={edit.title} maxLength={160} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
                    <Text label="Category" list="gallery-categories" value={edit.category} maxLength={80} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />
                    <Text label="Description for screen readers" value={edit.alt} maxLength={300} onChange={(e) => setEdit({ ...edit, alt: e.target.value })} />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" style={{ ...buttonGold, padding: '6px 14px', fontSize: '0.82rem' }} disabled={busy === i.id}
                        onClick={() => run(i.id, async () => { await updateGalleryPhoto(i.id, { title: edit.title, category: edit.category, altText: edit.alt }); setEditId(null); }, 'Photo details saved.')}>Save</button>
                      <button type="button" style={small} onClick={() => setEditId(null)}>Cancel</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div style={{ color: '#F3F4F6', fontWeight: 600, fontSize: '0.92rem' }}>{i.title}</div>
                      <div style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>{i.category}{i.uploaded ? ' · uploaded here' : ' · site photo'}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                      {canMove && (
                        <>
                          <button type="button" style={small} aria-label={`Move ${i.title} earlier`} disabled={busy === i.id || position === 0} onClick={() => run(i.id, () => moveGalleryPhoto(i.id, 'up'))}><ArrowUp size={14} /></button>
                          <button type="button" style={small} aria-label={`Move ${i.title} later`} disabled={busy === i.id || position === items.length - 1} onClick={() => run(i.id, () => moveGalleryPhoto(i.id, 'down'))}><ArrowDown size={14} /></button>
                        </>
                      )}
                      <button type="button" style={small} onClick={() => startEdit(i)}><Pencil size={14} /> Edit</button>
                      <button type="button" style={small} disabled={busy === i.id}
                        onClick={() => run(i.id, () => updateGalleryPhoto(i.id, { isPublished: !i.isPublished }), i.isPublished ? 'Photo hidden from the website.' : 'Photo is now visible on the website.')}>
                        {i.isPublished ? <><EyeOff size={14} /> Hide</> : <><Eye size={14} /> Show</>}
                      </button>
                      <button type="button" style={{ ...small, color: '#F87171', borderColor: '#7F1D1D' }} disabled={busy === i.id}
                        onClick={async () => {
                          const ok = await dlg.confirm({ title: 'Remove photo', message: `Remove “${i.title}” from the gallery? ${i.uploaded ? 'The uploaded file is deleted too.' : 'To bring it back later you would add it again.'}`, confirmLabel: 'Remove', danger: true });
                          if (ok) run(i.id, () => deleteGalleryPhoto(i.id), 'Photo removed.');
                        }}><Trash2 size={14} /> Remove</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
