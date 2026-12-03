import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Calendar } from 'lucide-react';
import GalleryView, { GalleryItem } from '../../components/GalleryView';
import { getGallery } from '../../lib/api';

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

/** Photo files in /public/images/gallery. [file name, category, title] */
const FOLDER_PHOTOS: [string, string, string][] = [
  ['mercedes-s-class-chauffeur-airport-tarmac-sunset', 'Airport Transfers', 'S-Class Chauffeur on the Airport Tarmac at Sunset'],
  ['mercedes-s-class-chauffeur-fleet-private-jet-terminal', 'Airport Transfers', 'S-Class Fleet at the Private Jet Terminal'],
  ['mercedes-s-class-chauffeur-private-jet-transfer', 'Airport Transfers', 'Private Jet Transfer by S-Class'],
  ['mercedes-v-class-dashboard-helicopter-transfer', 'Airport Transfers', 'V-Class Helicopter Transfer'],
  ['mercedes-e-class-executive-chauffeur-car-front', 'Vehicles', 'Mercedes E-Class Executive Chauffeur Car'],
  ['mercedes-e-class-executive-chauffeur-rear-view', 'Vehicles', 'Mercedes E-Class Rear View'],
  ['mercedes-e-class-chauffeur-country-estate', 'Executive Travel', 'E-Class Chauffeur at a Country Estate'],
  ['mercedes-e-class-chauffeur-home-pickup', 'Executive Travel', 'E-Class Chauffeur Home Pickup'],
  ['mercedes-e-class-chauffeur-night-city', 'Executive Travel', 'E-Class Chauffeur in the City at Night'],
  ['mercedes-e-class-chauffeur-night-office-pickup', 'Executive Travel', 'E-Class Night Office Pickup'],
  ['mercedes-v-class-executive-mpv-side-profile', 'Vehicles', 'Mercedes V-Class Executive MPV, Side Profile'],
  ['mercedes-v-class-executive-mpv-sliding-door', 'Vehicles', 'V-Class Executive MPV with Sliding Door'],
  ['mercedes-v-class-chauffeur-front-grille-closeup', 'Vehicles', 'V-Class Front Grille'],
  ['mercedes-v-class-s-class-chauffeur-fleet', 'Vehicles', 'V-Class and S-Class Chauffeur Fleet'],
  ['mercedes-v-class-chauffeur-city-street', 'Executive Travel', 'V-Class Chauffeur in the City'],
  ['mercedes-v-class-chauffeur-convoy-drivers-view', 'Events & Estates', 'V-Class Convoy, Driver’s View'],
  ['mercedes-v-class-chauffeur-cockpit-manor-driveway', 'Events & Estates', 'V-Class Cockpit on a Manor Driveway'],
  ['mercedes-v-class-chauffeur-country-house-event', 'Events & Estates', 'V-Class Chauffeur at a Country House Event'],
  ['mercedes-v-class-chauffeur-country-manor-arrival', 'Events & Estates', 'Country Manor Arrival by V-Class'],
  ['mercedes-v-class-chauffeur-country-manor-rear-view', 'Events & Estates', 'V-Class at a Country Manor, Rear View'],
  ['mercedes-v-class-chauffeur-countryside-estate', 'Events & Estates', 'V-Class Chauffeur at a Countryside Estate'],
  ['mercedes-v-class-chauffeur-fleet-old-course-hotel-st-andrews', 'Events & Estates', 'Fleet at the Old Course Hotel, St Andrews'],
  ['mercedes-v-class-chauffeur-old-course-hotel-st-andrews', 'Events & Estates', 'V-Class at the Old Course Hotel, St Andrews'],
  ['mercedes-v-class-chauffeur-fleet-racecourse-event', 'Events & Estates', 'Chauffeur Fleet at a Racecourse Event'],
  ['mercedes-v-class-chauffeur-manor-house', 'Events & Estates', 'V-Class Chauffeur at a Manor House'],
  ['mercedes-v-class-chauffeur-side-view-stately-home', 'Events & Estates', 'V-Class at a Stately Home, Side View'],
  ['mercedes-v-class-chauffeur-stately-home', 'Events & Estates', 'V-Class Chauffeur at a Stately Home'],
  ['mercedes-v-class-chauffeur-with-classic-car-manor', 'Events & Estates', 'V-Class and Classic Car at a Manor'],
  ['mercedes-v-class-cream-leather-passenger-seats', 'Interiors', 'V-Class Cream Leather Passenger Seats'],
  ['mercedes-v-class-interior-cup-holder-amenities', 'Interiors', 'V-Class On-board Amenities'],
  ['mercedes-v-class-luxury-leather-interior', 'Interiors', 'V-Class Luxury Leather Interior'],
  ['mercedes-v-class-spacious-passenger-cabin', 'Interiors', 'V-Class Spacious Passenger Cabin'],
  ['mercedes-v-class-vip-interior-captain-seats', 'Interiors', 'V-Class VIP Interior with Captain Seats'],
  ['luxury-executive-minibus-interior-ambient-lighting', 'Interiors', 'Executive Minibus Ambient Lighting'],
  ['luxury-executive-minibus-leather-seats', 'Interiors', 'Executive Minibus Leather Seats']
];

const FOLDER_ITEMS: GalleryItem[] = FOLDER_PHOTOS.map(([file, category, title]) => ({
  id: `f-${file}`,
  category,
  title,
  image: `/images/gallery/${file}.jpg`,
  alt: `${title}, Comfort Chauffeurs`
}));

export default async function GalleryPage() {
  // The photos are managed in Admin > Gallery. The built-in list below is only used if the list cannot be read from the server.
  // (The fleet's own vehicle photos are deliberately left out of the gallery.)
  const managed = await getGallery();
  const items: GalleryItem[] = managed ? managed.map((m) => ({ id: m.id, category: m.category, title: m.title, image: m.image, alt: m.alt })) : [...STATIC_ITEMS, ...FOLDER_ITEMS];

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
