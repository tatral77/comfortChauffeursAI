'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, X, ZoomIn } from 'lucide-react';

export interface GalleryItem {
  id: string;
  category: string;
  title: string;
  image: string;
  alt: string;
}

/** Gallery grid with category filters, visible captions and an accessible full-size viewer. */
export default function GalleryView({ items }: { items: GalleryItem[] }) {
  const categories = ['All', ...Array.from(new Set(items.map((i) => i.category)))];
  const [category, setCategory] = useState('All');
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const shown = category === 'All' ? items : items.filter((i) => i.category === category);
  const current = open !== null ? shown[open] : null;

  const show = (i: number, trigger: HTMLElement | null) => {
    opener.current = trigger;
    setOpen(i);
  };
  const close = useCallback(() => dialog.current?.close(), []);
  const step = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + shown.length) % shown.length)), [shown.length]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
  }, [open]);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, step]);

  return (
    <>
      <section className="section tone-gray">
        <div className="container">
          {categories.length > 2 && (
            <div role="group" aria-label="Filter photos by category" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', marginBottom: '36px' }}>
              {categories.map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className="gallery-filter" data-active={category === c}>
                  {c}
                </button>
              ))}
            </div>
          )}

          <ul className="gallery-grid">
            {shown.map((item, i) => (
              <li key={item.id}>
                <figure className="gallery-card">
                  <button type="button" className="gallery-thumb" onClick={(e) => show(i, e.currentTarget)} aria-label={`View larger: ${item.title}`}>
                    <Image src={item.image} alt={item.alt} unoptimized={item.image.startsWith('/gallery-media/')} fill sizes="(max-width: 768px) 100vw, (max-width: 1100px) 50vw, 33vw" quality={70} style={{ objectFit: 'cover' }} />
                    <span className="gallery-zoom" aria-hidden="true"><ZoomIn size={18} /></span>
                  </button>
                  <figcaption>
                    <strong>{item.title}</strong>
                    <span>{item.category}</span>
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p style={{ textAlign: 'center', color: 'var(--t-muted)' }}>No photos in this category yet.</p>}
        </div>
      </section>

      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={current ? current.title : 'Photo viewer'}
        onClose={() => {
          setOpen(null);
          opener.current?.focus();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        {current && (
          <div className="lightbox-inner">
            <button type="button" className="lightbox-btn lightbox-close" onClick={close} aria-label="Close viewer">
              <X size={22} />
            </button>
            <div className="lightbox-stage">
              {shown.length > 1 && (
                <button type="button" className="lightbox-btn lightbox-prev" onClick={() => step(-1)} aria-label="Previous photo">
                  <ChevronLeft size={26} />
                </button>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={current.image} alt={current.alt} />
              {shown.length > 1 && (
                <button type="button" className="lightbox-btn lightbox-next" onClick={() => step(1)} aria-label="Next photo">
                  <ChevronRight size={26} />
                </button>
              )}
            </div>
            <div className="lightbox-caption" aria-live="polite">
              <strong>{current.title}</strong>
              <span>
                {current.category} &middot; {(open ?? 0) + 1} of {shown.length}
              </span>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
