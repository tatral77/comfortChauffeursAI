import React from 'react';
import { AlertCircle } from 'lucide-react';

interface ErrorSummaryProps {
  title?: string;
  errors: string[];
}

export const ErrorSummary: React.FC<ErrorSummaryProps> = ({
  title = 'Please correct the following errors:',
  errors
}) => {
  if (!errors || errors.length === 0) return null;

  return (
    <div
      style={{
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        border: '1px solid #EF4444',
        padding: '20px',
        marginBottom: '28px',
        color: '#FCA5A5'
      }}
      role="alert"
      aria-labelledby="error-summary-heading"
      tabIndex={-1}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
        <AlertCircle size={20} color="#EF4444" />
        <h3 id="error-summary-heading" style={{ fontSize: '1.1rem', color: '#F87171' }}>
          {title}
        </h3>
      </div>
      <ul style={{ paddingLeft: '24px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {errors.map((err, i) => (
          <li key={i} style={{ fontSize: '0.92rem' }}>
            {err}
          </li>
        ))}
      </ul>
    </div>
  );
};
