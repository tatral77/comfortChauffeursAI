import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { RichText } from '../../components/RichText';
import { getPublishedCmsPage } from '../../lib/api';

export const metadata: Metadata = {
  title: 'Terms and Conditions — Comfort Chauffeurs London',
  description:
    'Website and service terms and conditions for Comfort Chauffeurs London. Please read carefully before booking.'
};

export default async function TermsPage() {
  // When the owner has published their own terms in Admin > CMS Content, show those instead of the built-in baseline.
  const cms = await getPublishedCmsPage('terms');
  if (cms) {
    return (
      <>
        <section style={{ padding: '60px 0 40px 0', backgroundColor: '#0E1215', borderBottom: '1px solid #1E262E', textAlign: 'center' }}>
          <div className="container">
            <span className="badge-gold" style={{ marginBottom: '12px' }}>Legal Reference</span>
            <h1 style={{ marginBottom: '12px' }}>{cms.title}</h1>
            <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1rem' }}>
              Last updated {new Date(cms.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          </div>
        </section>
        <section className="section tone-white">
          <div className="container" style={{ maxWidth: '840px' }}>
            <div style={{ backgroundColor: 'var(--t-card-bg)', border: '1px solid var(--t-card-line)', padding: 'clamp(24px, 5vw, 48px)', lineHeight: 1.8, color: 'var(--t-text)' }}>
              <RichText text={cms.content} />
              <p style={{ marginTop: '32px', fontSize: '0.88rem', color: 'var(--t-muted)' }}>
                Questions about these terms? Call {BUSINESS_INFO.phone} or email{' '}
                <a href={BUSINESS_INFO.emailMailto} className="link-accent">{BUSINESS_INFO.email}</a>.
              </p>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <section
        style={{
          padding: '60px 0 40px 0',
          backgroundColor: '#0E1215',
          borderBottom: '1px solid #1E262E',
          textAlign: 'center'
        }}
      >
        <div className="container">
          <span className="badge-gold" style={{ marginBottom: '12px' }}>
            Legal Reference
          </span>
          <h1 style={{ marginBottom: '12px' }}>Terms and Conditions</h1>
          <p style={{ maxWidth: '640px', margin: '0 auto', color: 'var(--t-muted)', fontSize: '1rem' }}>
            Please read these terms and conditions carefully before using our website and services.
          </p>
        </div>
      </section>

      <section className="section tone-white">
        <div className="container" style={{ maxWidth: '840px' }}>
          <div
            style={{
              backgroundColor: 'var(--t-card-bg)',
              border: '1px solid var(--t-card-line)',
              padding: 'clamp(24px, 5vw, 48px)',
              lineHeight: 1.8,
              color: 'var(--t-text)'
            }}
          >
            <div
              style={{
                backgroundColor: 'rgba(215, 182, 93, 0.08)',
                border: '1px solid var(--color-gold-border)',
                padding: '16px',
                marginBottom: '32px',
                fontSize: '0.88rem',
                color: 'var(--t-text)'
              }}
            >
              <strong>Notice:</strong> These terms are preserved from the original published website and provide the baseline operational framework for website usage and booking requests. Commercial cancellation windows, waiting fees, and flight delay allowances remain subject to final written confirmation by Comfort Chauffeurs.
            </div>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '24px', marginBottom: '12px' }}>
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing and using this website, you accept and agree to be bound by the terms and
              provisions of this agreement. When submitting a single-vehicle booking request, your request
              is subject to vehicle availability and written confirmation by Comfort Chauffeurs.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              2. Use License
            </h2>
            <p>
              Permission is granted to temporarily download one copy of the materials on this website for
              personal, non-commercial transitory viewing only. This is the grant of a license, not a
              transfer of title, and under this license you may not modify or copy the materials, use the
              materials for any commercial purpose, or attempt to decompile or reverse engineer any software
              contained on this website.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              3. Disclaimer
            </h2>
            <p>
              The materials on this website are provided on an &ldquo;as is&rdquo; basis. We make no warranties,
              expressed or implied, and hereby disclaim and negate all other warranties including, without
              limitation, implied warranties or conditions of merchantability, fitness for a particular purpose,
              or non-infringement of intellectual property or other violation of rights.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              4. Limitations
            </h2>
            <p>
              In no event shall Comfort Chauffeurs or our suppliers be liable for any damages (including,
              without limitation, damages for loss of data or profit, or due to business interruption)
              arising out of the use or inability to use the materials on this website.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              5. Revisions and Errata
            </h2>
            <p>
              We may revise these terms of service at any time without notice. By using this website you
              are agreeing to be bound by the then current version of these terms of service.
            </p>

            <h2 style={{ fontSize: '1.4rem', color: 'var(--t-heading)', marginTop: '32px', marginBottom: '12px' }}>
              6. Contact Information
            </h2>
            <p>
              If you have any questions about these Terms and Conditions, please contact us at:
            </p>
            <p style={{ color: 'var(--t-accent)', fontWeight: 500 }}>
              {BUSINESS_INFO.name}<br />
              {BUSINESS_INFO.address}<br />
              Email: <a href={BUSINESS_INFO.emailMailto}>{BUSINESS_INFO.email}</a><br />
              Phone: <a href={BUSINESS_INFO.phoneTel}>{BUSINESS_INFO.phone}</a>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
