'use client';

import React, { useEffect, useState } from 'react';
import { User, Mail, Phone, ShieldCheck, Calendar, Lock, Download, Trash2 } from 'lucide-react';
import { clearAuthSession, getStoredUser, syncSession } from '@/lib/auth';
import {
  changeMyPassword,
  exportMyData,
  getMyDeletionRequest,
  requestAccountClosure,
  updateMyProfile,
  withdrawAccountClosure
} from '@/lib/account';
import { PASSWORD_MIN_LENGTH } from '@/lib/authRecovery';
import PasswordInput from '@/components/PasswordInput';
import { useDialogs } from '@/components/DialogProvider';
import { UserProfile } from '@comfort-chauffeurs/contracts';

const card: React.CSSProperties = {
  backgroundColor: 'var(--color-surface)',
  border: '1px solid var(--color-gold-border)',
  padding: '28px',
  boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
  marginBottom: '24px'
};
const h2: React.CSSProperties = { fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-gold)', marginBottom: '16px' };
const label: React.CSSProperties = { display: 'block', fontSize: '0.8rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '6px' };
const input: React.CSSProperties = { width: '100%', padding: '12px 14px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFFFFF', fontSize: '0.95rem' };

export default function CustomerProfilePage() {
  const dlg = useDialogs();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [closure, setClosure] = useState<{ status: string } | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const u = getStoredUser();
    setUser(u);
    setName(u?.fullName || '');
    setPhone(u?.phone || '');
    getMyDeletionRequest().then((r) => setClosure(r && r.status === 'pending' ? r : null)).catch(() => undefined);
  }, []);

  if (!user) return null;
  const isCustomerOnly = user.roles.every((r) => r === 'customer');
  const changed = name.trim() !== (user.fullName || '') || phone.trim() !== (user.phone || '');

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMyProfile({ fullName: name.trim(), phone: phone.trim() });
      const fresh = await syncSession();
      if (fresh) setUser(fresh);
      dlg.notify('Your details have been saved.', 'success');
    } catch (err: any) {
      dlg.notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < PASSWORD_MIN_LENGTH) return dlg.notify(`Choose a password of at least ${PASSWORD_MIN_LENGTH} characters.`, 'error');
    if (next !== confirm) return dlg.notify('The two new passwords do not match.', 'error');
    setPwBusy(true);
    try {
      await changeMyPassword(current, next);
      dlg.notify('Password changed. Please sign in again with your new password.', 'success');
      setTimeout(() => {
        clearAuthSession();
        window.location.href = '/auth/login';
      }, 1500);
    } catch (err: any) {
      dlg.notify(err.message, 'error');
      setPwBusy(false);
    }
  };

  const download = async () => {
    setBusy('export');
    try {
      const data = await exportMyData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `comfort-chauffeurs-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      dlg.notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const closeAccount = async () => {
    const reason = await dlg.prompt({
      title: 'Close my account',
      message: 'We will remove your name, phone number and sign-in. We keep booking and payment records because the law requires it. You cannot do this while a booking is unfinished. Our team confirms by email.',
      inputLabel: 'Reason (optional)',
      confirmLabel: 'Ask us to close it',
      danger: true
    });
    if (reason === null) return;
    setBusy('close');
    try {
      const r = await requestAccountClosure(reason || undefined);
      setClosure(r);
      dlg.notify('Request sent. We will confirm by email.', 'success');
    } catch (err: any) {
      dlg.notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const withdraw = async () => {
    try {
      await withdrawAccountClosure();
      setClosure(null);
      dlg.notify('Your request was withdrawn. Your account stays open.', 'success');
    } catch (err: any) {
      dlg.notify(err.message, 'error');
    }
  };

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto' }}>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '8px' }}>Customer Profile</h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>Your details and account settings.</p>
      </div>

      <section style={card} aria-label="Your details">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px' }}>
          <div style={{ width: '56px', height: '56px', borderRadius: '50%', backgroundColor: 'rgba(215, 182, 93, 0.1)', border: '2px solid var(--color-gold)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-gold)' }}>
            <User size={28} />
          </div>
          <div style={{ display: 'grid', gap: '6px', fontSize: '0.9rem', color: '#FFFFFF' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><Mail size={16} color="var(--color-gold)" /> {user.email}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#4ADE80', textTransform: 'capitalize' }}><ShieldCheck size={16} /> {user.status || 'Active'}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-muted)' }}><Calendar size={16} /> Member since {user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '2026'}</span>
          </div>
        </div>
        <form onSubmit={saveProfile} style={{ display: 'grid', gap: '16px' }}>
          <div>
            <label htmlFor="profile-name" style={label}>Full name</label>
            <input id="profile-name" style={input} value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={120} required autoComplete="name" />
          </div>
          <div>
            <label htmlFor="profile-phone" style={label}><Phone size={12} style={{ verticalAlign: '-1px' }} /> Phone (optional)</label>
            <input id="profile-phone" style={input} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="+44 7700 900123" />
          </div>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem', margin: 0 }}>To change your email address, please contact our office.</p>
          <button type="submit" className="btn btn-primary" disabled={!changed || saving} style={{ justifyContent: 'center', padding: '12px' }}>{saving ? 'Saving...' : 'Save details'}</button>
        </form>
      </section>

      <section style={card} aria-label="Change password">
        <h2 style={h2}><Lock size={16} style={{ verticalAlign: '-2px' }} /> Change password</h2>
        <form onSubmit={savePassword} style={{ display: 'grid', gap: '16px' }}>
          <div>
            <label htmlFor="pw-current" style={label}>Current password</label>
            <PasswordInput id="pw-current" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pw-new" style={label}>New password (at least {PASSWORD_MIN_LENGTH} characters)</label>
            <PasswordInput id="pw-new" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pw-confirm" style={label}>Retype new password</label>
            <PasswordInput id="pw-confirm" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {confirm && next !== confirm && <div style={{ color: '#F87171', fontSize: '0.8rem', marginTop: '6px' }}>The passwords do not match yet.</div>}
          </div>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.82rem', margin: 0 }}>You will be signed out on every device and asked to sign in again.</p>
          <button type="submit" className="btn btn-outline" disabled={pwBusy} style={{ justifyContent: 'center', padding: '12px' }}>{pwBusy ? 'Changing...' : 'Change password'}</button>
        </form>
      </section>

      <section style={card} aria-label="Your data">
        <h2 style={h2}>Your data</h2>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: '16px' }}>
          Download a copy of the personal information we hold for you: your details, bookings, quotations, requests, messages and ratings.
        </p>
        <button type="button" className="btn btn-outline" onClick={download} disabled={busy === 'export'} style={{ padding: '12px 20px' }}>
          <Download size={16} aria-hidden="true" /> {busy === 'export' ? 'Preparing...' : 'Download my data'}
        </button>

        {isCustomerOnly && (
          <div style={{ marginTop: '28px', paddingTop: '20px', borderTop: '1px solid var(--color-border)' }}>
            <h3 style={{ color: '#FFFFFF', fontSize: '1rem', marginBottom: '8px' }}>Close my account</h3>
            {closure ? (
              <>
                <p role="status" style={{ color: '#FCD34D', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: '12px' }}>You asked us to close your account. Our team will confirm by email.</p>
                <button type="button" className="btn btn-outline" onClick={withdraw} style={{ padding: '10px 18px' }}>Withdraw my request</button>
              </>
            ) : (
              <>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', lineHeight: 1.6, marginBottom: '12px' }}>
                  We remove your name, phone number and sign-in. Booking and payment records are kept as the law requires.
                </p>
                <button type="button" className="btn btn-outline" onClick={closeAccount} disabled={busy === 'close'} style={{ padding: '10px 18px', color: '#F87171', borderColor: '#F87171' }}>
                  <Trash2 size={16} aria-hidden="true" /> Close my account
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
