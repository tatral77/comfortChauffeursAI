'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'style'>;

/** Password field with a lock icon and a show / hide button. */
export default function PasswordInput(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        style={{
          width: '100%',
          padding: '12px 48px 12px 40px',
          backgroundColor: 'rgba(255,255,255,0.03)',
          border: '1px solid var(--color-border)',
          color: '#FFFFFF',
          fontSize: '0.95rem'
        }}
      />
      <Lock
        size={18}
        color="var(--color-gold)"
        aria-hidden="true"
        style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: '44px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          border: 'none',
          color: 'var(--color-gold)',
          cursor: 'pointer'
        }}
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}
