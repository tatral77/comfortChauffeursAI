'use client';

import React, { useState } from 'react';
import Image from 'next/image';

/**
 * A vehicle photo that fills its frame. If the uploaded photo cannot be loaded, the bundled picture for the vehicle is shown
 * instead of the alt text.
 */
export default function VehiclePhoto({ src, slug, alt = '', sizes, quality, fit = 'contain', priority, style }: {
  src: string;
  slug: string;
  alt?: string;
  sizes: string;
  quality?: number;
  fit?: 'contain' | 'cover';
  priority?: boolean;
  style?: React.CSSProperties;
}) {
  const fallback = `/images/vehicles/${slug}.jpg`;
  const [failed, setFailed] = useState(false);
  const shown = failed ? fallback : src;
  return (
    <Image
      key={shown}
      src={shown}
      alt={alt}
      fill
      sizes={sizes}
      quality={quality}
      priority={priority}
      style={{ objectFit: fit, ...style }}
      onError={() => { if (!failed && src !== fallback) setFailed(true); }}
    />
  );
}
