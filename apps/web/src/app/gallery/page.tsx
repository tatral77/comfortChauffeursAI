'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Calendar } from 'lucide-react';

interface GalleryItem {
  id: string;
  category: 'Airport Transfers' | 'Vehicles' | 'Chauffeurs';
  title: string;
  image: string;
  alt: string;
}

const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: '1',
    category: 'Airport Transfers',
    title: 'Heathrow Terminal Chauffeur Arrival',
    image: '/images/gallery/gallery-1.jpg',
    alt: 'Executive Mercedes waiting at London airport arrivals'
  },
  {
    id: '2',
    category: 'Vehicles',
    title: 'Mercedes-Benz S-Class Interior',
    image: '/images/gallery/gallery-2.jpg',
    alt: 'Interior luxury leather cabin and legroom'
  },
  {
    id: '3',
    category: 'Chauffeurs',
    title: 'Professional Chauffeur in Formal Attire',
    image: '/images/gallery/gallery-3.jpg',
    alt: 'Comfort Chauffeurs uniformed professional opening vehicle door'
  },
  {
    id: '4',
    category: 'Airport Transfers',
    title: 'VIP Airport Meet & Greet',
    image: '/images/hero/slide-2.jpg',
    alt: 'Chauffeur assisting airport passenger with luggage'
  },
  {
    id: '5',
    category: 'Vehicles',
    title: 'Executive S-Class Saloon Exterior',
    image: '/images/vehicles/mercedes-benz-s-class-580-e.jpg',
    alt: 'Mercedes Benz S-Class 580 E parked in London'
  },
  {
    id: '6',
    category: 'Vehicles',
    title: 'Mercedes-Benz V-Class Luxury MPV',
    image: '/images/vehicles/mercedes-benz-v-class.jpg',
    alt: 'Spacious luxury V-Class MPV for delegations'
  },
  {
    id: '7',
    category: 'Chauffeurs',
    title: 'London Operations & Chauffeur Team',
    image: '/images/about/chauffeurs-1.jpg',
    alt: 'Comfort Chauffeurs London team and vehicle fleet'
  },
  {
    id: '8',
    category: 'Chauffeurs',
    title: 'Executive Chauffeur Standby',
    image: '/images/about/chauffeurs-2.jpg',
    alt: 'Professional driver beside prestige saloon'
  }
];

export default function GalleryPage() {
  const [activeCategory, setActiveCategory] = useState<string>('All');

  const filtered =
    activeCategory === 'All'
      ? GALLERY_ITEMS
      : GALLERY_ITEMS.filter((item) => item.category === activeCategory);

  return (
    <>
      <section
        style={{
          padding: '80px 0 60px 0',
          backgroundColor: '#0E1215',
          borderBottom: '1px solid #1E262E',
          textAlign: 'center'
        }}
      >
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>
            Visual Showcase
          </span>
          <h1 style={{ marginBottom: '16px' }}>Gallery</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Discover our luxury fleet, verified chauffeurs, and airport transfers in action across London.
          </p>

          {/* Category Filter Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginTop: '32px'
            }}
            role="tablist"
            aria-label="Gallery category filters"
          >
            {['All', 'Airport Transfers', 'Vehicles', 'Chauffeurs'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                role="tab"
                aria-selected={activeCategory === cat}
                style={{
                  padding: '8px 20px',
                  backgroundColor: activeCategory === cat ? 'var(--color-gold)' : 'transparent',
                  color: activeCategory === cat ? 'var(--color-charcoal)' : '#FFFFFF',
                  border: activeCategory === cat ? '1px solid var(--color-gold)' : '1px solid #232B32',
                  borderRadius: '0px',
                  fontFamily: 'var(--font-serif)',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section tone-gray">
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
              gap: '28px',
              marginBottom: '56px'
            }}
          >
            {filtered.map((item) => (
              <div
                key={item.id}
                className="luxury-card"
                style={{ backgroundColor: 'var(--t-card-bg)', overflow: 'hidden' }}
              >
                <div style={{ position: 'relative', aspectRatio: '755/500', overflow: 'hidden' }}>
                  <img loading="lazy" decoding="async"
                    src={item.image}
                    alt={item.alt}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transition: 'transform 0.4s ease'
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: '12px',
                      right: '12px',
                      backgroundColor: 'rgba(14, 18, 21, 0.85)',
                      border: '1px solid var(--color-gold-border)',
                      padding: '4px 10px',
                      fontSize: '0.78rem',
                      color: 'var(--color-gold)',
                      textTransform: 'uppercase'
                    }}
                  >
                    {item.category}
                  </div>
                </div>
                <div style={{ padding: '20px' }}>
                  <h3 style={{ fontSize: '1.15rem', color: 'var(--t-heading)', marginBottom: '4px' }}>
                    {item.title}
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--t-muted)', marginBottom: 0 }}>
                    {item.alt}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div style={{ textAlign: 'center' }}>
            <Link href="/book" className="btn btn-primary">
              <Calendar size={18} />
              <span>Book a Chauffeur Journey</span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
