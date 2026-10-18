'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserPlus, User, Mail, Phone, Lock, ArrowRight, AlertCircle } from 'lucide-react';
import { registerUser } from '@/lib/auth';

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await registerUser(email, password, fullName, phone);
      router.push('/customer/dashboard');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please verify your details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div
        style={{
          width: '100%',
          maxWidth: '500px',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-gold-border)',
          padding: '40px 32px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.6)'
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              margin: '0 auto 16px',
              border: '1px solid var(--color-gold)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-gold)'
            }}
          >
            <UserPlus size={28} />
          </div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.8rem', color: '#FFFFFF', marginBottom: '8px' }}>
            Create Customer Account
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            Manage and claim luxury reservations, view official quotations, and request modifications.
          </p>
        </div>

        {error && (
          <div
            style={{
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid var(--color-error)',
              padding: '12px 16px',
              marginBottom: '24px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: '#FCA5A5',
              fontSize: '0.88rem'
            }}
          >
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '16px' }}>
            <label htmlFor="auth-full-name" style={{ display: 'block', fontSize: '0.85rem', color: '#FFFFFF', marginBottom: '6px' }}>
              Full Name *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="auth-full-name"
                autoComplete="name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Lord Julian Hastings"
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 40px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.95rem'
                }}
              />
              <User
                size={18}
                color="var(--color-gold)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label htmlFor="auth-email-address" style={{ display: 'block', fontSize: '0.85rem', color: '#FFFFFF', marginBottom: '6px' }}>
              Email Address *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="auth-email-address"
                autoComplete="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 40px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.95rem'
                }}
              />
              <Mail
                size={18}
                color="var(--color-gold)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label htmlFor="auth-contact-phone-optional" style={{ display: 'block', fontSize: '0.85rem', color: '#FFFFFF', marginBottom: '6px' }}>
              Contact Phone (optional)
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="auth-contact-phone-optional"
                autoComplete="tel"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+44 7700 900123"
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 40px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.95rem'
                }}
              />
              <Phone
                size={18}
                color="var(--color-gold)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label htmlFor="auth-password-min-8-characters" style={{ display: 'block', fontSize: '0.85rem', color: '#FFFFFF', marginBottom: '6px' }}>
              Password (min. 8 characters) *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="auth-password-min-8-characters"
                autoComplete="new-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 40px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.95rem'
                }}
              />
              <Lock
                size={18}
                color="var(--color-gold)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: '100%', padding: '14px', justifyContent: 'center', fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer' }}
          >
            {loading ? 'Registering...' : 'Create Account'}
            <ArrowRight size={18} />
          </button>
        </form>

        <div style={{ marginTop: '24px', textAlign: 'center', fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
          Already have an account?{' '}
          <Link href="/auth/login" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
