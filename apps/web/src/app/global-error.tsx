'use client';

/** Last-resort boundary (replaces the root layout), so it carries its own minimal styling. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en-GB">
      <body style={{ margin: 0, background: '#0E1215', color: '#E2E8F0', fontFamily: 'Georgia, serif' }}>
        <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '24px' }} role="alert">
          <div style={{ maxWidth: '560px' }}>
            <h1 style={{ color: '#D7B65D', fontWeight: 500 }}>Comfort Chauffeurs</h1>
            <p style={{ lineHeight: 1.7 }}>
              Something went wrong on our side. Please try again, or call us on +44 20 3617 1118.
            </p>
            <button
              type="button"
              onClick={() => reset()}
              style={{ background: '#D7B65D', color: '#192026', border: 0, padding: '14px 28px', fontSize: '1rem', cursor: 'pointer', minHeight: '48px' }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
