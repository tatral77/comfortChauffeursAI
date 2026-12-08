import { BrandSpinner } from '@/components/BrandSpinner';

/** Shown while the next page is being prepared, so moving between pages never looks frozen. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14, padding: '60px 20px' }}>
      <BrandSpinner size={72} />
      <p style={{ fontFamily: 'var(--font-serif)', color: 'var(--color-gold)', margin: 0 }}>Loading...</p>
    </div>
  );
}
