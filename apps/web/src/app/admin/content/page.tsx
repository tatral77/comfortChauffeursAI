'use client';

import React, { useEffect, useState } from 'react';
import { FileCode, Edit, Save, CheckCircle2 } from 'lucide-react';
import { getAdminCmsPages, updateAdminCmsPage } from '@/lib/api';
import { CmsPageDto } from '@comfort-chauffeurs/contracts';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

export default function AdminContentPage() {
  const dlg = useDialogs();
  const [pages, setPages] = useState<CmsPageDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPage, setSelectedPage] = useState<CmsPageDto | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('published');
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const fetchPages = async () => {
    try {
      const data = await getAdminCmsPages();
      setPages(data);
      if (data.length > 0 && !selectedPage) {
        selectPage(data[0]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const selectPage = (p: CmsPageDto) => {
    setSelectedPage(p);
    setTitle(p.title);
    setContent(p.content);
    setStatus(p.status);
    setSavedSuccess(false);
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPage) return;
    setSaving(true);
    setSavedSuccess(false);
    try {
      const updated = await updateAdminCmsPage(selectedPage.slug, {
        title,
        content,
        status
      });
      setSavedSuccess(true);
      await fetchPages();
      setSelectedPage(updated);
    } catch (err: any) {
      dlg.notify(err.message || 'Failed to update CMS page.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>
          Content Management (CMS)
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
          Draft, version, and publish static legal, company, and editorial pages.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: '24px' }}>
        {/* Left: Pages List */}
        <div
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            padding: '16px'
          }}
        >
          <div style={{ fontSize: '0.82rem', color: 'var(--color-gold)', textTransform: 'uppercase', marginBottom: '12px', fontWeight: 600 }}>
            Pages
          </div>

          {loading ? (
            <LoadingState message="Loading pages..." />
          ) : (
            <div style={{ display: 'grid', gap: '6px' }}>
              {pages.map((p) => {
                const isSelected = selectedPage?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPage(p)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      width: '100%',
                      padding: '10px 12px',
                      backgroundColor: isSelected ? 'rgba(215, 182, 93, 0.12)' : 'transparent',
                      border: isSelected ? '1px solid var(--color-gold)' : '1px solid transparent',
                      color: isSelected ? 'var(--color-gold)' : '#DDD',
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{p.title}</span>
                    <span style={{ fontSize: '0.75rem', color: '#888' }}>/{p.slug} ({p.status})</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Page Editor */}
        <div
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            padding: '28px'
          }}
        >
          {selectedPage ? (
            <form onSubmit={handleSave}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: '#FFFFFF' }}>
                  Edit Page: {selectedPage.slug}
                </h2>
                {savedSuccess && (
                  <div style={{ color: '#4ADE80', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}>
                    <CheckCircle2 size={16} /> {status === 'published' ? 'Saved & published' : 'Saved as a draft (not on the website)'}
                  </div>
                )}
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#FFF', marginBottom: '6px' }}>
                  Page Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{ width: '100%', padding: '10px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.9rem' }}
                />
              </div>

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#FFF', marginBottom: '6px' }}>
                  Publication Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  style={{ width: '200px', padding: '8px 12px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.85rem' }}
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '0.82rem', color: '#FFF', marginBottom: '6px' }}>
                  Page Content
                </label>
                <textarea
                  required
                  rows={14}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  style={{ width: '100%', padding: '12px', backgroundColor: '#141A1E', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.88rem', lineHeight: 1.6, fontFamily: 'monospace' }}
                />
                <p style={{ fontSize: '0.78rem', color: '#9CA3AF', marginTop: '8px', lineHeight: 1.6 }}>
                  Formatting: <code>## Heading</code>, <code>### Sub-heading</code>, <code>- list item</code>, <code>**bold**</code>,{' '}
                  <code>[link text](https://example.com)</code>. Leave a blank line between paragraphs. No HTML is needed or allowed.
                  {selectedPage.slug === 'terms' && ' The Terms page on the website shows this text once the page is Published; until then it shows the built-in baseline terms.'}
                </p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn btn-primary"
                  style={{ padding: '10px 24px', fontSize: '0.9rem' }}
                >
                  <Save size={16} />
                  <span>{saving ? 'Saving...' : 'Save & Update'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>Select a page to edit.</div>
          )}
        </div>
      </div>
    </div>
  );
}
