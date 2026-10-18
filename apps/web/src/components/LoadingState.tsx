'use client';

import React from 'react';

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
        padding: '60px 20px',
        color: '#CBD5E1'
      }}
      role="status"
      aria-live="polite"
    >
      <div
        style={{
          width: '44px',
          height: '44px',
          border: '3px solid rgba(215, 182, 93, 0.2)',
          borderTopColor: 'var(--color-gold)',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite',
          marginBottom: '16px'
        }}
      />
      <p style={{ fontFamily: 'var(--font-serif)', fontSize: '1.05rem', color: 'var(--color-gold)' }}>
        {message}
      </p>
      <style jsx>{`
        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </div>
  );
};
