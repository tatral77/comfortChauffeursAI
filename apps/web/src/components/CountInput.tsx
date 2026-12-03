'use client';

import React, { useEffect, useState } from 'react';

interface CountInputProps {
  id: string;
  value: number;
  min: number;
  max?: number;
  onChange: (n: number) => void;
  className?: string;
  /** Styling for pages that use inline styles instead of the shared form-input class (the admin screens). */
  style?: React.CSSProperties;
  ariaLabel?: string;
}

/**
 * A whole-number field that can be edited on a phone. A plain type="number" input that snaps back to a default the moment it is cleared
 * leaves no way to type a new number (the old digit comes straight back). Here the text can be emptied and retyped, the value is only
 * kept when it is a valid number in range, and it is tidied up when the field loses focus. The - and + buttons cover the quick cases.
 */
export default function CountInput({ id, value, min, max, onChange, className, style, ariaLabel }: CountInputProps) {
  const [text, setText] = useState(String(value));
  // Follow outside changes (a different vehicle lowering the maximum, a reset) while the field is not being edited.
  useEffect(() => { setText((t) => (t !== '' && Number(t) === value ? t : String(value))); }, [value]);

  const clamp = (n: number) => Math.max(min, max != null ? Math.min(max, n) : n);
  const commit = (n: number) => { const v = clamp(n); setText(String(v)); onChange(v); };

  const btn: React.CSSProperties = { width: 44, minWidth: 44, border: '1px solid var(--color-gold-border)', background: 'transparent', color: 'var(--color-gold)', fontSize: '1.25rem', cursor: 'pointer', lineHeight: 1 };

  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 6 }}>
      <button type="button" aria-label="Decrease" style={btn} disabled={value <= min} onClick={() => commit(value - 1)}>−</button>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        className={className}
        aria-label={ariaLabel}
        style={{ ...style, textAlign: 'center', minWidth: 0 }}
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, '');
          if (digits === '') { setText(''); return; }
          let n = parseInt(digits, 10);
          // Going over the maximum is corrected straight away, so a larger number never stays on screen.
          if (max != null && n > max) { n = max; setText(String(max)); onChange(max); return; }
          setText(digits);
          if (n >= min) onChange(n);
        }}
        onBlur={() => commit(text === '' ? min : parseInt(text, 10))}
      />
      <button type="button" aria-label="Increase" style={btn} disabled={max != null && value >= max} onClick={() => commit(value + 1)}>+</button>
    </div>
  );
}
