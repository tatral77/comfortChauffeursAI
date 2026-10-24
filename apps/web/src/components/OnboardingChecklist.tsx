'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle } from 'lucide-react';
import { dispatchRequest } from '@/lib/api';

interface Step { key: string; label: string; done: boolean; href: string | null; hint: string; optional?: boolean }

/** "Getting started" for a new partner: what is done and what is next, with a link to each step. Hidden once everything is done. */
export default function OnboardingChecklist() {
  const [data, setData] = useState<{ steps: Step[]; progress: number } | null>(null);

  useEffect(() => {
    dispatchRequest('GET', '/supplier/vehicles/checklist').then((r: any) => setData(r)).catch(() => setData(null));
  }, []);

  if (!data || data.progress === 100) return null;
  const next = data.steps.find((s) => !s.done && !s.optional);

  return (
    <section className="pm-card pm-onboard" aria-label="Getting started" style={{ marginBottom: 24 }}>
      <div className="pm-card-head">
        <h2>Getting started</h2>
        <span className="pm-chip pm-gold pm-chip-lg">{data.progress}% done</span>
      </div>
      <div className="pm-bar" role="progressbar" aria-valuenow={data.progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${data.progress}%` }} /></div>
      <ul className="pm-steps">
        {data.steps.map((s) => (
          <li key={s.key} className={s.done ? 'is-done' : next?.key === s.key ? 'is-next' : ''}>
            <span className="pm-step-ico">{s.done ? <CheckCircle2 size={20} color="#1d6b46" aria-hidden="true" /> : <Circle size={20} color="#b9b2a3" aria-hidden="true" />}</span>
            <span className="pm-step-text">
              <strong>{s.label}{s.optional ? ' (optional)' : ''}</strong>
              {!s.done && s.hint && <span className="pm-sub">{s.hint}</span>}
            </span>
            {!s.done && s.href && <Link href={s.href} className="btn btn-outline pm-btn">{next?.key === s.key ? 'Do this next' : 'Open'}</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
