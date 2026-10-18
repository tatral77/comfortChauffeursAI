'use client';

import React, { useEffect, useState } from 'react';
import { User, Mail, Phone, ShieldCheck, Calendar } from 'lucide-react';
import { getStoredUser } from '@/lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';

export default function CustomerProfilePage() {
  const [user, setUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    setUser(getStoredUser());
  }, []);

  if (!user) return null;

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto' }}>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '8px' }}>
          Customer Profile
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
          Your verified client credentials and communication preferences.
        </p>
      </div>

      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-gold-border)',
          padding: '36px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '28px', borderBottom: '1px solid var(--color-border)', paddingBottom: '24px' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: 'rgba(215, 182, 93, 0.1)',
              border: '2px solid var(--color-gold)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-gold)'
            }}
          >
            <User size={32} />
          </div>
          <div>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: '#FFFFFF', marginBottom: '4px' }}>
              {user.fullName}
            </h2>
            <div style={{ display: 'flex', gap: '6px' }}>
              {user.roles.map((r) => (
                <span
                  key={r}
                  style={{
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    backgroundColor: 'rgba(215, 182, 93, 0.15)',
                    color: 'var(--color-gold)',
                    border: '1px solid var(--color-gold)',
                    padding: '2px 8px'
                  }}
                >
                  {r}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gap: '20px', fontSize: '0.95rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Mail size={18} color="var(--color-gold)" />
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Email</div>
              <div style={{ color: '#FFFFFF' }}>{user.email}</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Phone size={18} color="var(--color-gold)" />
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Phone</div>
              <div style={{ color: '#FFFFFF' }}>{user.phone || 'Not provided'}</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <ShieldCheck size={18} color="var(--color-gold)" />
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Account Status</div>
              <div style={{ color: '#4ADE80', textTransform: 'capitalize' }}>{user.status || 'Active'}</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Calendar size={18} color="var(--color-gold)" />
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Member Since</div>
              <div style={{ color: '#FFFFFF' }}>
                {user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '2026'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
