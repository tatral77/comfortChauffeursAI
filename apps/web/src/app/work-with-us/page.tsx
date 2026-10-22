import type { Metadata } from 'next';
import WorkWithUsPage from './WorkWithUsClient';

export const metadata: Metadata = {
  title: 'Work With Us — Chauffeurs and Partner Companies',
  description:
    'Apply to drive with Comfort Chauffeurs as an independent chauffeur or partner company. Submit your licence and vehicle documents online and track your application.',
  alternates: { canonical: '/work-with-us' }
};

export default function Page() {
  return <WorkWithUsPage />;
}
