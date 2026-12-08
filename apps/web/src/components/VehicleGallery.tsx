'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface GalleryImage {
  id: string;
  url: string;
  altText: string;
}

interface Props {
  images: GalleryImage[];
  name: string;
  category: string;
}

/** Large image with thumbnails. The first image is the vehicle's primary photo. */
export default function VehicleGallery({ images, name, category }: Props) {
  const [index, setIndex] = useState(0);
  const count = images.length;
  const current = images[Math.min(index, count - 1)];
  if (!current) return null;

  const go = (delta: number) => setIndex((i) => (i + delta + count) % count);

  return (
    <div style={{ marginBottom: '24px' }}>
      <div
        style={{ position: 'relative', backgroundColor: 'var(--t-card-bg)', border: '1px solid #232B32', aspectRatio: '800/402', overflow: 'hidden' }}
        role="group"
        aria-roledescription="carousel"
        aria-label={`${name} photos`}
        tabIndex={count > 1 ? 0 : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') go(-1);
          if (e.key === 'ArrowRight') go(1);
        }}
      >
        <Image
          key={current.id}
          src={current.url}
          alt={current.altText || `${name}, photo ${index + 1} of ${count}`}
          fill
          priority={index === 0}
          sizes="(max-width: 768px) 100vw, 640px"
          quality={80}
          style={{ objectFit: 'contain' }}
        />
        <div
          style={{
            position: 'absolute',
            top: '16px',
            left: '16px',
            backgroundColor: 'rgba(14, 18, 21, 0.9)',
            border: '1px solid var(--color-gold-border)',
            padding: '6px 14px',
            color: 'var(--color-gold)',
            fontFamily: 'var(--font-serif)',
            textTransform: 'uppercase',
            fontSize: '0.85rem'
          }}
        >
          {category}
        </div>

        {count > 1 && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => go(-1)} style={arrow('left')}>
              <ChevronLeft size={20} />
            </button>
            <button type="button" aria-label="Next photo" onClick={() => go(1)} style={arrow('right')}>
              <ChevronRight size={20} />
            </button>
            <div
              aria-live="polite"
              style={{ position: 'absolute', right: '12px', bottom: '12px', backgroundColor: 'rgba(14, 18, 21, 0.85)', color: '#E2E8F0', fontSize: '0.78rem', padding: '3px 10px' }}
            >
              {index + 1} / {count}
            </div>
          </>
        )}
      </div>

      {count > 1 && (
        <ul style={{ listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(88px, 100%), 1fr))', gap: '8px', marginTop: '8px', padding: 0 }}>
          {images.map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1}`}
                aria-current={i === index}
                style={{
                  position: 'relative',
                  display: 'block',
                  width: '100%',
                  aspectRatio: '800/402',
                  padding: 0,
                  cursor: 'pointer',
                  overflow: 'hidden',
                  background: '#0E1215',
                  border: `1px solid ${i === index ? 'var(--color-gold)' : '#232B32'}`,
                  opacity: i === index ? 1 : 0.7
                }}
              >
                <Image src={img.url} alt="" fill sizes="120px" quality={50} style={{ objectFit: 'cover' }} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const arrow = (side: 'left' | 'right'): React.CSSProperties => ({
  position: 'absolute',
  top: '50%',
  [side]: '10px',
  transform: 'translateY(-50%)',
  width: '40px',
  height: '40px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: 'rgba(14, 18, 21, 0.8)',
  border: '1px solid var(--color-gold-border)',
  color: 'var(--color-gold)',
  cursor: 'pointer'
});
