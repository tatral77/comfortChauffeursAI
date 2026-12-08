'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { AdminSiteStat, AdminTestimonial } from '@comfort-chauffeurs/contracts';
import { Area, Check, Grid, Notice, Section, Select, Text, buttonGhost, buttonGold } from '@/components/admin/fleetForm';
import { TeamTab, ValuesTab } from '@/components/admin/SiteContentTabs';
import {
  SOURCE_LABELS,
  createStat,
  createTestimonial,
  deleteStat,
  deleteTestimonial,
  listStats,
  listTestimonials,
  updateStat,
  updateTestimonial
} from '@/lib/siteContentAdmin';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

type Msg = { type: 'success' | 'error'; text: string } | null;

const blankReview = { authorName: '', authorDetail: '', body: '', rating: '', source: 'direct', sourceUrl: '', serviceType: '', consentConfirmed: false, isPublished: false, sortOrder: '100' };
const blankStat = { label: '', value: '', note: '', isPublished: false, sortOrder: '100' };

const badge = (on: boolean): React.CSSProperties => ({
  display: 'inline-block',
  padding: '2px 8px',
  fontSize: '0.72rem',
  fontWeight: 700,
  background: on ? '#064E3B' : '#374151',
  color: on ? '#34D399' : '#D1D5DB'
});

export default function SiteContentPage() {
  const dlg = useDialogs();
  const [tab, setTab] = useState<'reviews' | 'figures' | 'team' | 'values'>('reviews');
  const [reviews, setReviews] = useState<AdminTestimonial[]>([]);
  const [stats, setStats] = useState<AdminSiteStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<Msg>(null);

  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState({ ...blankReview });
  const [editingStat, setEditingStat] = useState<string | 'new' | null>(null);
  const [statForm, setStatForm] = useState({ ...blankStat });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([listTestimonials(), listStats()]);
      setReviews(r);
      setStats(s);
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const openReview = (r?: AdminTestimonial) => {
    setMsg(null);
    setEditing(r ? r.id : 'new');
    setForm(
      r
        ? { authorName: r.authorName, authorDetail: r.authorDetail || '', body: r.body, rating: r.rating ? String(r.rating) : '', source: r.source, sourceUrl: r.sourceUrl || '', serviceType: r.serviceType || '', consentConfirmed: r.consentConfirmed, isPublished: r.isPublished, sortOrder: String(r.sortOrder) }
        : { ...blankReview }
    );
  };

  async function saveReview(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const payload = {
      authorName: form.authorName.trim(),
      authorDetail: form.authorDetail.trim() || null,
      body: form.body.trim(),
      rating: form.rating ? parseInt(form.rating, 10) : null,
      source: form.source,
      sourceUrl: form.sourceUrl.trim() || null,
      serviceType: form.serviceType.trim() || null,
      consentConfirmed: form.consentConfirmed,
      isPublished: form.isPublished,
      sortOrder: parseInt(form.sortOrder || '100', 10)
    };
    try {
      if (editing === 'new') await createTestimonial(payload);
      else await updateTestimonial(editing!, payload);
      setEditing(null);
      setMsg({ type: 'success', text: 'Review saved.' });
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(r: AdminTestimonial) {
    setMsg(null);
    try {
      await updateTestimonial(r.id, { isPublished: !r.isPublished });
      setMsg({ type: 'success', text: r.isPublished ? 'Review hidden from the website.' : 'Review published.' });
      await load();
    } catch (err: any) {
      if (!r.isPublished) openReview(r);
      setMsg({ type: 'error', text: err.message });
    }
  }

  async function removeReview(r: AdminTestimonial) {
    if (!(await dlg.confirm({ title: 'Delete this review', message: `Delete the review from ${r.authorName}? It is removed from the website.`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      await deleteTestimonial(r.id);
      setMsg({ type: 'success', text: 'Review deleted.' });
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  const openStat = (s?: AdminSiteStat) => {
    setMsg(null);
    setEditingStat(s ? s.id : 'new');
    setStatForm(s ? { label: s.label, value: s.value, note: s.note || '', isPublished: s.isPublished, sortOrder: String(s.sortOrder) } : { ...blankStat });
  };

  async function saveStat(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const payload = { label: statForm.label.trim(), value: statForm.value.trim(), note: statForm.note.trim() || null, isPublished: statForm.isPublished, sortOrder: parseInt(statForm.sortOrder || '100', 10) };
    try {
      if (editingStat === 'new') await createStat(payload);
      else await updateStat(editingStat!, payload);
      setEditingStat(null);
      setMsg({ type: 'success', text: 'Figure saved.' });
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function removeStat(s: AdminSiteStat) {
    if (!(await dlg.confirm({ title: 'Delete this figure', message: `Delete the figure "${s.label}"?`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      await deleteStat(s.id);
      setMsg({ type: 'success', text: 'Figure deleted.' });
      await load();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    }
  }

  if (loading) return <LoadingState message="Loading..." />;

  const publishedReviews = reviews.filter((r) => r.isPublished).length;
  const publishedStats = stats.filter((s) => s.isPublished).length;

  return (
    <div style={{ maxWidth: '1000px' }}>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>Site Content</h1>
      <p style={{ color: '#9CA3AF', margin: '4px 0 20px' }}>
        Reviews and figures on the home page, and the team and values on the About page. Nothing appears on the website until you publish it. Terms and Conditions are edited under CMS Content.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', maxWidth: '100%', background: '#12171B', padding: '4px', border: '1px solid #28313E', width: 'fit-content', marginBottom: '20px' }}>
        {([['reviews', `Reviews (${publishedReviews} of ${reviews.length} published)`], ['figures', `Figures (${publishedStats} of ${stats.length} published)`], ['team', 'Team'], ['values', 'Values']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => { setTab(k); setMsg(null); }}
            style={{ padding: '8px 16px', border: 'none', cursor: 'pointer', fontSize: '0.85rem', background: tab === k ? '#D7B65D' : 'transparent', color: tab === k ? '#0E1217' : '#9CA3AF', fontWeight: tab === k ? 700 : 500 }}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && <Notice type={msg.type}>{msg.text}</Notice>}

      {tab === 'team' && <TeamTab />}
      {tab === 'values' && <ValuesTab />}

      {tab === 'reviews' && (
        <>
          <Section title="Customer reviews" hint="Publish a review only when it is genuine and the customer agreed to it being shown. The six reviews carried over from the previous website are drafts until you confirm them.">
            <div style={{ marginBottom: '16px' }}>
              <button type="button" style={buttonGold} onClick={() => openReview()}>+ Add review</button>
            </div>

            {editing && (
              <form onSubmit={saveReview} style={{ background: '#1A2127', border: '1px solid #374151', padding: '18px', marginBottom: '18px' }}>
                <h3 style={{ color: '#F3F4F6', margin: '0 0 12px', fontSize: '1.05rem' }}>{editing === 'new' ? 'Add review' : 'Edit review'}</h3>
                <Grid>
                  <Text label="Reviewer name *" required maxLength={120} value={form.authorName} onChange={(e) => setForm({ ...form, authorName: e.target.value })} hint="Shown on the website." />
                  <Text label="Detail (optional)" maxLength={120} value={form.authorDetail} onChange={(e) => setForm({ ...form, authorDetail: e.target.value })} placeholder="e.g. Wedding client" />
                  <Text label="Order" type="number" min="0" max="10000" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} hint="Lower numbers show first." />
                </Grid>
                <Area label="Review *" required maxLength={1000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
                <div style={{ height: '14px' }} />
                <Grid>
                  <Select label="Star rating" value={form.rating} onChange={(e) => setForm({ ...form, rating: e.target.value })} hint="Leave blank if the review has no rating.">
                    <option value="">No rating</option>
                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
                  </Select>
                  <Select label="Where it came from" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                    {Object.entries(SOURCE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                  <Text label="Link to the original (https)" type="url" maxLength={300} value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} placeholder="https://..." />
                </Grid>
                <Check
                  label="I confirm this review is genuine and the customer agreed to it being shown on our website"
                  checked={form.consentConfirmed}
                  onChange={(v) => setForm({ ...form, consentConfirmed: v, isPublished: v ? form.isPublished : false })}
                />
                <Check label="Show on the website" checked={form.isPublished} onChange={(v) => setForm({ ...form, isPublished: v, consentConfirmed: v ? true : form.consentConfirmed })} hint="Ticking this also confirms the statement above." />
                <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                  <button type="submit" style={{ ...buttonGold, opacity: saving ? 0.6 : 1 }} disabled={saving}>{saving ? 'Saving...' : 'Save review'}</button>
                  <button type="button" style={buttonGhost} onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </form>
            )}

            {reviews.length === 0 && <div style={{ color: '#9CA3AF' }}>No reviews yet.</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {reviews.map((r) => (
                <div key={r.id} style={{ background: '#1A2127', border: '1px solid #374151', padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div>
                      <strong style={{ color: '#F3F4F6' }}>{r.authorName}</strong>
                      {r.authorDetail && <span style={{ color: '#9CA3AF' }}> &middot; {r.authorDetail}</span>}
                      {r.rating ? <span style={{ color: '#D7B65D' }}> &middot; {'★'.repeat(r.rating)}</span> : null}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={badge(r.isPublished)}>{r.isPublished ? 'PUBLISHED' : 'DRAFT'}</span>
                      <span style={{ fontSize: '0.75rem', color: '#9CA3AF' }}>{SOURCE_LABELS[r.source] || r.source}</span>
                      {!r.consentConfirmed && <span style={{ fontSize: '0.75rem', color: '#F59E0B' }}>consent not confirmed</span>}
                    </div>
                  </div>
                  <p style={{ color: '#D1D5DB', fontSize: '0.9rem', margin: '8px 0 10px', lineHeight: 1.6 }}>{r.body}</p>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button type="button" style={{ ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem', color: '#D7B65D', borderColor: '#D7B65D' }} onClick={() => togglePublish(r)}>
                      {r.isPublished ? 'Hide from website' : 'Publish'}
                    </button>
                    <button type="button" style={{ ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => openReview(r)}>Edit</button>
                    <button type="button" style={{ ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem', color: '#F87171', borderColor: '#7F1D1D' }} onClick={() => removeReview(r)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}

      {tab === 'figures' && (
        <Section title="Headline figures" hint="Short, true numbers for the gold band on the home page, such as years trading or journeys completed. Enter only figures you can back up. The band is hidden while no figure is published.">
          <div style={{ marginBottom: '16px' }}>
            <button type="button" style={buttonGold} onClick={() => openStat()}>+ Add figure</button>
          </div>

          {editingStat && (
            <form onSubmit={saveStat} style={{ background: '#1A2127', border: '1px solid #374151', padding: '18px', marginBottom: '18px' }}>
              <h3 style={{ color: '#F3F4F6', margin: '0 0 12px', fontSize: '1.05rem' }}>{editingStat === 'new' ? 'Add figure' : 'Edit figure'}</h3>
              <Grid>
                <Text label="Value *" required maxLength={40} value={statForm.value} onChange={(e) => setStatForm({ ...statForm, value: e.target.value })} placeholder="e.g. 12+ or 4.9/5" />
                <Text label="Label *" required maxLength={80} value={statForm.label} onChange={(e) => setStatForm({ ...statForm, label: e.target.value })} placeholder="e.g. Years of chauffeuring" />
                <Text label="Order" type="number" min="0" max="10000" value={statForm.sortOrder} onChange={(e) => setStatForm({ ...statForm, sortOrder: e.target.value })} />
              </Grid>
              <Text label="Small print (optional)" maxLength={160} value={statForm.note} onChange={(e) => setStatForm({ ...statForm, note: e.target.value })} placeholder="e.g. Based on 120 Google reviews, October 2026" hint="Say where the figure comes from and when." />
              <Check label="Show on the website" checked={statForm.isPublished} onChange={(v) => setStatForm({ ...statForm, isPublished: v })} />
              <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
                <button type="submit" style={{ ...buttonGold, opacity: saving ? 0.6 : 1 }} disabled={saving}>{saving ? 'Saving...' : 'Save figure'}</button>
                <button type="button" style={buttonGhost} onClick={() => setEditingStat(null)}>Cancel</button>
              </div>
            </form>
          )}

          {stats.length === 0 && <div style={{ color: '#9CA3AF' }}>No figures yet.</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {stats.map((s) => (
              <div key={s.id} style={{ background: '#1A2127', border: '1px solid #374151', padding: '14px 16px', display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <span style={{ fontFamily: 'Taviraj, serif', fontSize: '1.4rem', color: '#D7B65D' }}>{s.value}</span>
                  <span style={{ color: '#F3F4F6', marginLeft: '10px' }}>{s.label}</span>
                  {s.note && <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>{s.note}</div>}
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={badge(s.isPublished)}>{s.isPublished ? 'PUBLISHED' : 'DRAFT'}</span>
                  <button type="button" style={{ ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem', color: '#D7B65D', borderColor: '#D7B65D' }} onClick={async () => { try { await updateStat(s.id, { isPublished: !s.isPublished }); await load(); } catch (err: any) { setMsg({ type: 'error', text: err.message }); } }}>
                    {s.isPublished ? 'Hide' : 'Publish'}
                  </button>
                  <button type="button" style={{ ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => openStat(s)}>Edit</button>
                  <button type="button" style={{ ...buttonGhost, padding: '4px 10px', fontSize: '0.78rem', color: '#F87171', borderColor: '#7F1D1D' }} onClick={() => removeStat(s)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
