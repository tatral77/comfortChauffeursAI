'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ListingEditor from '@/components/admin/ListingEditor';

/** Website listing on its own (no fleet vehicle attached). */
export default function ListingPage() {
  const params = useParams<{ id: string }>();
  return (
    <div style={{ maxWidth: '1000px' }}>
      <Link href="/admin/resources" style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>&larr; Fleet &amp; Resources</Link>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#F3F4F6', margin: '8px 0 4px' }}>
        {params.id === 'new' ? 'Add website listing' : 'Edit website listing'}
      </h1>
      <p style={{ color: '#9CA3AF', margin: '0 0 20px', fontSize: '0.9rem' }}>
        What customers see on the fleet page and the vehicle detail page, with the photo gallery.
      </p>
      <ListingEditor listingId={params.id} />
    </div>
  );
}
