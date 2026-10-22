'use client';

import React, { useState, useEffect } from 'react';
import { Send, CheckCircle } from 'lucide-react';
import { CreateContactEnquiryDto, ContactEnquiryResponseDto } from '@comfort-chauffeurs/contracts';
import { FormField } from './FormField';
import { ErrorSummary } from './ErrorSummary';
import { submitContactEnquiry } from '../lib/api';

const SERVICE_OPTIONS = ['Airport transfer', 'Business travel', 'Wedding chauffeur', 'Event chauffeur', 'Hourly hire', 'Long-term chauffeur', 'Corporate account', 'Chauffeured tour', 'Roadshow or multi-stop day', 'Not sure yet'];

export const ContactForm: React.FC = () => {
  const [formData, setFormData] = useState<CreateContactEnquiryDto>({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
    privacyAccepted: false,
    honeypot: ''
  });

  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ContactEnquiryResponseDto | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  useEffect(() => {
    setIdempotencyKey(`cc-enq-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);
    // Links such as /contact-us?topic=Corporate%20account start the subject for the visitor.
    try {
      const topic = new URLSearchParams(window.location.search).get('topic');
      if (topic) setFormData((prev) => (prev.subject ? prev : { ...prev, subject: topic.slice(0, 200) }));
    } catch {
      /* no query string */
    }
  }, []);

  const handleChange = (field: keyof CreateContactEnquiryDto, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: string[] = [];

    if (!formData.name.trim()) errs.push('Full name is required.');
    if (formData.name.length > 120) errs.push('Name cannot exceed 120 characters.');

    if (!formData.email.trim() || !formData.email.includes('@')) {
      errs.push('A valid email address is required.');
    }

    if (formData.subject && formData.subject.length > 200) {
      errs.push('Subject cannot exceed 200 characters.');
    }

    if (!formData.message.trim()) {
      errs.push('Message is required.');
    }
    if (formData.message.length > 10000) {
      errs.push('Message exceeds the maximum limit of 10,000 characters.');
    }

    if (!formData.privacyAccepted) {
      errs.push('You must acknowledge the privacy notice before sending your message.');
    }

    if (errs.length > 0) {
      setErrors(errs);
      return;
    }

    setSubmitting(true);
    setErrors([]);

    try {
      const res = await submitContactEnquiry(formData, idempotencyKey);
      setResult(res);
    } catch (err: any) {
      setErrors([err.message || 'Unable to submit your message. Please try again.']);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div
        className="luxury-card"
        style={{
          padding: '40px',
          backgroundColor: 'var(--t-card-bg)',
          border: '1px solid var(--color-gold)',
          textAlign: 'center'
        }}
      >
        <div
          style={{
            width: '60px',
            height: '60px',
            margin: '0 auto 16px auto',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid #10B981',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <CheckCircle size={32} color="#10B981" />
        </div>

        <h3 style={{ fontSize: '1.6rem', color: 'var(--t-heading)', marginBottom: '10px' }}>
          Message Received
        </h3>

        <div
          style={{
            display: 'inline-block',
            backgroundColor: 'var(--color-gold-muted)',
            border: '1px solid var(--color-gold-border)',
            padding: '6px 16px',
            fontFamily: 'monospace',
            fontSize: '1.05rem',
            color: 'var(--t-accent)',
            marginBottom: '20px'
          }}
        >
          Reference: {result.reference}
        </div>

        <p style={{ color: 'var(--t-text)', lineHeight: 1.7, marginBottom: '24px' }}>
          {result.message}
        </p>

        <button
          type="button"
          onClick={() => {
            setResult(null);
            setFormData({
              name: '',
              email: '',
              phone: '',
              subject: '',
              message: '',
              privacyAccepted: false,
              honeypot: ''
            });
            setIdempotencyKey(`cc-enq-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);
          }}
          className="btn btn-outline"
        >
          Send Another Message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="luxury-card" style={{ padding: '36px', backgroundColor: 'var(--t-card-bg)' }}>
      <h3 style={{ fontSize: '1.5rem', marginBottom: '8px', color: 'var(--t-heading)' }}>
        Send Us a Message
      </h3>
      <p style={{ color: 'var(--t-muted)', fontSize: '0.92rem', marginBottom: '24px' }}>
        For multi-vehicle enquiries, custom itineraries or event travel, please send your requirements below.
      </p>

      <ErrorSummary errors={errors} />

      {/* Honeypot field (hidden from genuine users) */}
      <div style={{ display: 'none' }} aria-hidden="true">
        <label htmlFor="website_url">Leave this field blank</label>
        <input
          id="website_url"
          type="text"
          value={formData.honeypot || ''}
          onChange={(e) => handleChange('honeypot', e.target.value)}
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <div className="grid-2">
        <FormField id="contactName" label="Your Name" required>
          <input
            id="contactName"
            type="text"
            className="form-input"
            placeholder="e.g. Eleanor Vance"
            value={formData.name}
            onChange={(e) => handleChange('name', e.target.value)}
            maxLength={120}
          />
        </FormField>

        <FormField id="contactEmail" label="Email Address" required>
          <input
            id="contactEmail"
            type="email"
            className="form-input"
            placeholder="e.g. eleanor@example.co.uk"
            value={formData.email}
            onChange={(e) => handleChange('email', e.target.value)}
            maxLength={255}
          />
        </FormField>
      </div>

      <div className="grid-2">
        <FormField id="contactPhone" label="Telephone Number (Optional)">
          <input
            id="contactPhone"
            type="tel"
            className="form-input"
            placeholder="e.g. +44 20 7946 0919"
            value={formData.phone || ''}
            onChange={(e) => handleChange('phone', e.target.value)}
            maxLength={50}
          />
        </FormField>

        <FormField id="contactService" label="Service of interest (Optional)">
          <select
            id="contactService"
            className="form-input"
            value={SERVICE_OPTIONS.includes(formData.subject || '') ? formData.subject : ''}
            onChange={(e) => handleChange('subject', e.target.value)}
          >
            <option value="">Select...</option>
            {SERVICE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </FormField>

        <FormField id="contactSubject" label="Subject (Optional)">
          <input
            id="contactSubject"
            type="text"
            className="form-input"
            placeholder="e.g. 3-Vehicle Wedding Delegation Quote"
            value={formData.subject || ''}
            onChange={(e) => handleChange('subject', e.target.value)}
            maxLength={200}
          />
        </FormField>
      </div>

      <FormField
        id="contactMessage"
        label="Message"
        hint={`Character limit: ${formData.message.length} / 10,000`}
        required
      >
        <textarea
          id="contactMessage"
          rows={6}
          className="form-textarea"
          placeholder="Please include dates, times, vehicle preferences, and itinerary details..."
          value={formData.message}
          onChange={(e) => handleChange('message', e.target.value)}
          maxLength={10000}
        />
      </FormField>

      <div style={{ marginBottom: '24px' }}>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={formData.privacyAccepted}
            onChange={(e) => handleChange('privacyAccepted', e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: 'var(--color-gold)' }}
            required
          />
          <span style={{ fontSize: '0.88rem', color: 'var(--t-text)' }}>
            I acknowledge that my submitted contact details will be used by Comfort Chauffeurs to respond to this enquiry in accordance with the Privacy Notice.
          </span>
        </label>
      </div>

      <button type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%' }}>
        {submitting ? (
          'Sending Message...'
        ) : (
          <>
            <Send size={16} />
            <span>Send Message</span>
          </>
        )}
      </button>
    </form>
  );
};
