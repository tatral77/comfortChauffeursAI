import type { Metadata } from 'next';
import { Check } from 'lucide-react';
import WorkWithUsPage from './WorkWithUsClient';
import { FaqBlock, type Faq } from '../../components/ServiceSections';

export const metadata: Metadata = {
  title: 'Work With Us — Chauffeurs and Partner Companies',
  description:
    'Apply to drive with Comfort Chauffeurs as an independent chauffeur or partner company. Submit your licence and vehicle documents online and track your application.',
  alternates: { canonical: '/work-with-us' }
};

const REQUIREMENTS = [
  'A valid TfL private hire driver licence (independent chauffeurs)',
  'A valid driving licence and the right to work in the UK',
  'A private hire licensed, insured and MOT-tested vehicle with hire and reward insurance',
  'Experience in chauffeuring or customer-facing work, and a well-presented, courteous manner',
  'Good knowledge of London and its airports, and clear English',
  'For companies: company details and the licences, insurance and vehicle documents for each driver and vehicle you offer'
];

const STEPS = [
  { t: 'Apply and create your sign-in', d: 'Choose Independent Chauffeur or Company, complete the form and choose a password. Your account is created when you apply; you can save a draft first.' },
  { t: 'Upload your documents', d: 'Add your licence, insurance and vehicle documents on this page or from your account.' },
  { t: 'We review it', d: 'Our team checks your application and documents and may ask for more information. You can follow the status in your account.' },
  { t: 'Start receiving work', d: 'Once approved you can see and respond to jobs that match you. Groups and preferred status are managed by our operations team.' }
];

const FAQS: Faq[] = [
  { q: 'Do I need my own vehicle?', a: 'Independent chauffeurs and companies work with their own licensed vehicles. Our own company chauffeurs are recruited separately; contact us if that is what you are looking for.' },
  { q: 'Which documents will I need?', a: 'Typically your TfL private hire driver licence, driving licence, vehicle insurance, MOT and vehicle licensing documents. The application form shows exactly what is required for you.' },
  { q: 'How long does the review take?', a: 'It depends on how complete your documents are. You will see the status in your account, and we will contact you if we need anything else.' },
  { q: 'Will I get work straight away?', a: 'Approval lets you see and respond to suitable jobs. Availability of work depends on demand and on your vehicles and location.' },
  { q: 'Can I apply from the mobile app?', a: 'Not yet. Please apply here on the website; once approved you can sign in to the mobile app to manage your jobs.' }
];

export default function Page() {
  return (
    <>
      <section className="section tone-white public-light">
        <div className="container" style={{ maxWidth: '980px' }}>
          <span className="eyebrow">Join our network</span>
          <h1 style={{ fontSize: 'clamp(1.9rem, 4vw, 2.6rem)', marginBottom: '14px' }}>Work with Comfort Chauffeurs</h1>
          <p style={{ maxWidth: '680px', marginBottom: '28px' }}>
            We work with independent chauffeurs and partner companies who share our standards of punctuality, discretion and presentation.
          </p>
          <h2 style={{ fontSize: '1.3rem', marginBottom: '14px' }}>What we look for</h2>
          <ul style={{ listStyle: 'none', display: 'grid', gap: '10px', padding: 0, marginBottom: '32px' }}>
            {REQUIREMENTS.map((r) => (
              <li key={r} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <Check size={18} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '4px' }} aria-hidden="true" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
          <h2 style={{ fontSize: '1.3rem', marginBottom: '14px' }}>How it works</h2>
          <ol className="steps-grid">
            {STEPS.map((s, i) => (
              <li key={s.t} className="luxury-card">
                <span className="step-no" aria-hidden="true">{i + 1}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <WorkWithUsPage />

      <FaqBlock faqs={FAQS} title="Questions from applicants" />
    </>
  );
}
