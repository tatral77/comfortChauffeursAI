import React from 'react';
import { APP_LINKS } from '../lib/siteConfig';

const AppleGlyph = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
    <path d="M16.37 12.62c-.03-2.62 2.14-3.88 2.24-3.94-1.22-1.78-3.12-2.03-3.8-2.06-1.62-.16-3.16.95-3.98.95-.82 0-2.09-.93-3.44-.9-1.77.03-3.4 1.03-4.31 2.61-1.84 3.19-.47 7.91 1.32 10.5.88 1.27 1.92 2.7 3.29 2.65 1.32-.05 1.82-.85 3.42-.85 1.6 0 2.05.85 3.45.82 1.42-.03 2.32-1.29 3.19-2.57 1.01-1.47 1.42-2.9 1.45-2.97-.03-.01-2.78-1.07-2.81-4.24zM13.8 4.9c.73-.88 1.22-2.1 1.08-3.32-1.05.04-2.31.7-3.06 1.58-.67.78-1.26 2.02-1.1 3.2 1.17.09 2.35-.6 3.08-1.46z" />
  </svg>
);

const PlayGlyph = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#34A853" d="M3.6 2.4c-.3.3-.5.8-.5 1.4v16.4c0 .6.2 1.1.5 1.4l9.2-9.6L3.6 2.4z" />
    <path fill="#FBBC04" d="M16 8.9l-3.2 3.3 3.2 3.4 3.7-2.1c1-.6 1-1.5 0-2.1L16 8.9z" />
    <path fill="#4285F4" d="M3.6 2.4l9.2 9.8L16 8.9 5.3 2.2c-.7-.4-1.3-.3-1.7.2z" />
    <path fill="#EA4335" d="M3.6 21.6c.4.4 1 .5 1.7.2L16 15.6l-3.2-3.4-9.2 9.4z" />
  </svg>
);

function Badge({ href, glyph, small, big }: { href: string; glyph: React.ReactNode; small: string; big: string }) {
  const inner = (
    <>
      <span className="app-badge-glyph">{glyph}</span>
      <span className="app-badge-text">
        <small>{href ? small : 'Coming soon'}</small>
        <b>{big}</b>
      </span>
    </>
  );
  return href ? (
    <a className="app-badge" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${small} ${big}`}>
      {inner}
    </a>
  ) : (
    <span className="app-badge is-soon" role="img" aria-label={`${big}: coming soon`}>
      {inner}
    </span>
  );
}

/** Download badges for the iPhone and Android apps (links come from NEXT_PUBLIC_IOS_APP_URL and NEXT_PUBLIC_ANDROID_APP_URL). */
export const AppBadges: React.FC = () => (
  <div className="app-badges">
    <Badge href={APP_LINKS.ios} glyph={<AppleGlyph />} small="Download on the" big="App Store" />
    <Badge href={APP_LINKS.android} glyph={<PlayGlyph />} small="Get it on" big="Google Play" />
  </div>
);
