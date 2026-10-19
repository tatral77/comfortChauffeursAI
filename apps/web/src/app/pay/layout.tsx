import type { Metadata } from 'next';
import React from 'react';

// A payment link is private: keep it out of search results.
export const metadata: Metadata = { title: 'Secure payment', robots: { index: false, follow: false } };

export default function PayLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
