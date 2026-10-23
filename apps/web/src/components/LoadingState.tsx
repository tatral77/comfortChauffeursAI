'use client';

import React from 'react';
import { BrandSpinner } from './BrandSpinner';

interface LoadingStateProps {
  message?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message = 'Loading Comfort Chauffeurs...'
}) => {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '14px',
        padding: '60px 20px',
        color: '#CBD5E1'
      }}
      role="status"
      aria-live="polite"
    >
      <BrandSpinner size={76} />
      <p style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--color-gold)', margin: 0 }}>
        {message}
      </p>
    </div>
  );
};
