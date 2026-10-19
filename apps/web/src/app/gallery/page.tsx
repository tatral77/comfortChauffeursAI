import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar } from 'lucide-react';
import GalleryView, { GalleryItem } from '../../components/GalleryView';
import { getVehicles } from '../../lib/api';

export const metadata: Metadata = {
  title: 'Gallery — Fleet, Chauffeurs & Airport Transfers',
  description: 'Photos of the Comfort Chauffeurs fleet, our chauffeurs and airport transfers in London.'
};

/** Fixed photos. Vehicle photos come from the fleet itself (Admin > Fleet), so a new vehicle photo appears here automatically. */
const STATIC_ITEMS: GalleryItem[] = [
  { id: 's1', category: 'Airport Transfers', title: 'Heathrow Terminal Chauffeur Arrival', image: '/images/gallery/gallery-1.jpg', alt: 'Executive Mercedes waiting at London airport arrivals' },
  { id: 's2', category: 'Vehicles', title: 'Mercedes-Benz S-Class Interior', image: '/images/gallery/gallery-2.jpg', alt: 'Interior luxury leather cabin and legroom' },
  { id: 's3', category: 'Chauffeurs', title: 'Professional Chauffeur in Formal Attire', image: '/images/gallery/gallery-3.jpg', alt: 'Comfort Chauffeurs professional chauffeur opening a vehicle door' },
  { id: 's4', category: 'Airport Transfers', title: 'Airport Meet & Greet', image: '/images/hero/slide-2.jpg', alt: 'Chauffeur assisting an airport passenger with luggage' },
  { id: 's7', category: 'Chauffeurs', title: 'London Operations & Chauffeur Team', image: '/images/about/chauffeurs-1.jpg', alt: 'Comfort Chauffeurs London team and vehicle fleet' },
  { id: 's8', category: 'Chauffeurs', title: 'Executive Chauffeur Standby', image: '/images/about/chauffeurs-2.jpg', alt: 'Professional driver beside a prestige saloon' }
];

export default async function GalleryPage() {
  const vehicles = await getVehicles();
  const seen = new Set(STATIC_ITEMS.map((i) => i.image));
  const vehicleItems: GalleryItem[] = [];
  for (const v of vehicles) {
    const photos = v.images && v.images.length > 0 ? v.images : [{ id: `${v.slug}-primary`, url: v.publicImagePath, altText: v.displayName }];
    photos.forEach((p, idx) => {
      if (!p.url || seen.has(p.url)) return;
      seen.add(p.url);
      vehicleItems.push({
        id: `v-${p.id}`,
        category: 'Vehicles',
        title: idx === 0 ? v.displayName : `${v.displayName}, photo ${idx + 1}`,
        image: p.url,
        alt: p.altText || v.displayName
      });
    });
  }
  const items = [...STATIC_ITEMS.slice(0, 2), ...vehicleItems, ...STATIC_ITEMS.slice(2)];

  return (
    <>
      <section style={{ padding: '80px 0 60px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>Visual Showcase</span>
          <h1 style={{ marginBottom: '16px' }}>Gallery</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1.1rem' }}>
            Our fleet, our chauffeurs and airport transfers in London. Select any photo to see it larger.
          </p>
        </div>
      </section>

      <GalleryView items={items} />

      <section className="tone-white" style={{ padding: '48px 0', textAlign: 'center' }}>
        <div className="container">
          <Link href="/book" className="btn btn-primary">
            <Calendar size={18} />
            <span>Book a Chauffeur Journey</span>
          </Link>
        </div>
      </section>
    </>
  );
}
