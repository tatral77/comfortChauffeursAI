'use client';

import React, { useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';

/**
 * Office map. Nothing is requested from Google until the visitor presses "Show map", so merely opening the
 * contact page shares no data with a third party. Directions open in Google Maps in a new tab.
 */
export const MapEmbed: React.FC<{ address: string }> = ({ address }) => {
  const [shown, setShown] = useState(false);
  const q = encodeURIComponent(address);
  return (
    <div className="map-embed">
      {shown ? (
        <iframe
          title={`Map showing ${address}`}
          src={`https://www.google.com/maps?q=${q}&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      ) : (
        <div className="map-placeholder">
          <MapPin size={28} aria-hidden="true" color="var(--t-accent)" />
          <p>{address}</p>
          <button type="button" className="btn btn-outline-gold" onClick={() => setShown(true)}>
            Show map
          </button>
          <span className="map-note">Loads an interactive map from Google.</span>
        </div>
      )}
      <a
        href={`https://www.google.com/maps/dir/?api=1&destination=${q}`}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-primary map-directions"
      >
        <Navigation size={16} aria-hidden="true" />
        <span>Get directions</span>
      </a>
    </div>
  );
};
