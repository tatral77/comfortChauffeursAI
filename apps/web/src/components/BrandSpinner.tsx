import React from 'react';

/**
 * Waiting spinner in the style of the site logo: a gold monogram with the car-roofline swoosh, circled by a turning arc.
 * Pure SVG + CSS (see .brand-spinner in globals.css), safe in server and client components.
 */
export const BrandSpinner: React.FC<{ size?: number; label?: string }> = ({ size = 72, label }) => (
  <span className="brand-spinner" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <svg viewBox="0 0 100 100" width={size} height={size} focusable="false">
      <circle className="bs-track" cx="50" cy="50" r="44" fill="none" strokeWidth="3" />
      <circle className="bs-arc" cx="50" cy="50" r="44" fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="70 207" />
      <g className="bs-mark">
        <path d="M22 60 C 30 44, 44 40, 58 40 C 70 40, 78 48, 80 60" fill="none" strokeWidth="3" strokeLinecap="round" />
        <text x="50" y="62" textAnchor="middle" fontSize="27" fontWeight="600" fontFamily="Taviraj, Georgia, serif" letterSpacing="1">CC</text>
        <path d="M30 70 H70" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  </span>
);
