'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { loadStripe, type Stripe } from '@stripe/stripe-js';
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { getPublicLink, startPublicCheckout, sandboxComplete } from '@/lib/paymentsApi';
import { track } from '@/lib/analytics';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

const INK = '#192026';
const GOLD = '#D7B65D';
const GOLD_DARK = '#C4A44E';
const MUTED = '#5B6672';
const LINE = '#E3E6EA';

// One Stripe.js per publishable key, loaded when the card form is first needed.
const stripeCache = new Map<string, Promise<Stripe | null>>();
const stripeFor = (key: string) => {
  if (!stripeCache.has(key)) stripeCache.set(key, loadStripe(key));
  return stripeCache.get(key)!;
};

/** Look of Stripe's own fields, matched to the site: gold accent, dark text, soft rounded inputs. */
const appearance = {
  theme: 'stripe' as const,
  variables: {
    colorPrimary: GOLD_DARK,
    colorText: INK,
    colorTextSecondary: MUTED,
    colorDanger: '#B91C1C',
    colorBackground: '#FFFFFF',
    fontFamily: 'Mulish, system-ui, sans-serif',
    fontSizeBase: '15px',
    spacingUnit: '4px',
    borderRadius: '10px'
  },
  rules: {
    '.Input': { border: `1px solid ${LINE}`, boxShadow: 'none', padding: '12px 14px' },
    '.Input:focus': { border: `1px solid ${GOLD_DARK}`, boxShadow: '0 0 0 3px rgba(215,182,93,0.25)' },
    '.Label': { fontWeight: '600', fontSize: '13px', color: INK },
    '.Tab': { border: `1px solid ${LINE}`, boxShadow: 'none' },
    '.Tab--selected': { border: `1px solid ${GOLD_DARK}`, boxShadow: '0 0 0 3px rgba(215,182,93,0.25)' }
  }
};

const spin: React.CSSProperties = {
  width: 18, height: 18, borderRadius: '50%', border: '2px solid rgba(25,32,38,0.25)', borderTopColor: INK,
  display: 'inline-block', animation: 'ccspin 0.8s linear infinite'
};

/** The payment form. Card details are typed into Stripe's own fields and go straight to Stripe; this page never sees them. */
function CardForm({ amountPence, onSubmitted }: { amountPence: number; onSubmitted: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  // Apple Pay and Google Pay buttons: shown only when this device and browser can use one.
  const [hasWallet, setHasWallet] = useState(false);

  /** Takes the payment with whatever is in the Stripe fields (card form or a wallet) and reports the outcome. */
  async function confirm() {
    if (!stripe || !elements) return;
    setBusy(true);
    setMessage('');
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        // Needed only for cards that ask the bank to confirm on another page (3D Secure) and for some wallets: the customer comes back here.
        confirmParams: { return_url: `${window.location.origin}${window.location.pathname}?returned=1` },
        redirect: 'if_required'
      });
      if (error) {
        setMessage(error.message || 'The payment did not go through. Please check your card details or try another card.');
        return;
      }
      // Stripe has the payment. We mark the booking paid only when Stripe's confirmation reaches our server, which the page waits for.
      if (paymentIntent && (paymentIntent.status === 'succeeded' || paymentIntent.status === 'processing' || paymentIntent.status === 'requires_capture')) onSubmitted();
      else setMessage('Your card was declined or the payment could not be completed. Nothing has been charged. Please check your card details or try another card.');
    } catch {
      setMessage('We could not reach the card service. Nothing has been charged. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    await confirm();
  }

  return (
    <form onSubmit={pay}>
      <div style={{ display: hasWallet ? 'block' : 'none' }}>
        <ExpressCheckoutElement
          options={{
            buttonHeight: 50,
            buttonTheme: { applePay: 'black', googlePay: 'black' },
            buttonType: { applePay: 'plain', googlePay: 'plain' },
            layout: { maxColumns: 2, maxRows: 1, overflow: 'auto' }
          }}
          onReady={({ availablePaymentMethods }) => setHasWallet(!!availablePaymentMethods && Object.values(availablePaymentMethods).some(Boolean))}
          onConfirm={() => { void confirm(); }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 0', color: MUTED, fontSize: '0.82rem' }} aria-hidden="true">
          <span style={{ flex: 1, height: 1, background: LINE }} />
          <span>or pay with card</span>
          <span style={{ flex: 1, height: 1, background: LINE }} />
        </div>
      </div>

      <PaymentElement options={{ layout: 'tabs', wallets: { applePay: 'never', googlePay: 'never' } }} onReady={() => setLoadFailed(false)} onLoadError={() => setLoadFailed(true)} />

      {loadFailed && (
        <p role="alert" style={{ color: '#B91C1C', marginTop: 12, fontSize: '0.9rem' }}>
          The card form could not be loaded. This payment may already have been taken, or the link is no longer valid. Nothing more will be charged. Please refresh the page, and if it still shows this, contact Comfort Chauffeurs.
        </p>
      )}

      <button
        type="submit"
        disabled={!stripe || busy || loadFailed}
        style={{
          width: '100%', marginTop: 20, padding: '15px 18px', border: `1px solid ${GOLD_DARK}`, borderRadius: 10, background: GOLD, color: INK,
          fontFamily: 'inherit', fontSize: '1.02rem', fontWeight: 800, letterSpacing: '0.01em', cursor: busy ? 'progress' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, boxShadow: '0 2px 0 rgba(25,32,38,0.12)'
        }}
      >
        {busy ? (<><span style={spin} aria-hidden="true" /> Taking payment...</>) : (<><Lock size={17} aria-hidden="true" /> Pay {gbp(amountPence)}</>)}
      </button>

      {message && (
        <div role="alert" style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '0.9rem' }}>
          {message}
        </div>
      )}
    </form>
  );
}

/** Small reassurance row under the form. */
function TrustRow() {
  const chip: React.CSSProperties = { border: `1px solid ${LINE}`, borderRadius: 6, padding: '3px 9px', fontSize: '0.72rem', fontWeight: 700, color: MUTED, background: '#FAFBFC' };
  return (
    <div style={{ marginTop: 20, paddingTop: 16, borderTop: `1px solid ${LINE}`, textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={chip}>Visa</span>
        <span style={chip}>Mastercard</span>
        <span style={chip}>Apple Pay</span>
        <span style={chip}>Google Pay</span>
      </div>
      <p style={{ margin: 0, fontSize: '0.8rem', color: MUTED, display: 'inline-flex', alignItems: 'center', gap: 6, lineHeight: 1.5 }}>
        <ShieldCheck size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
        <span>Payments are encrypted and processed securely by Stripe. We never see or store your card details.</span>
      </p>
    </div>
  );
}

/**
 * Hosted payment page opened from a link. Coming back to this page, or pressing a button here, never marks a payment as
 * successful: only the payment provider's confirmation does. The page just keeps asking the server for the real status.
 */
export default function PayPage() {
  const params = useParams();
  const token = params?.token as string;
  const [view, setView] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [session, setSession] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStarted = useRef(false);

  const load = useCallback(async () => {
    try { setView(await getPublicLink(token)); setError(''); } catch (e: any) { setError(e.message || 'This payment link was not found.'); }
  }, [token]);

  useEffect(() => {
    load();
    timer.current = setInterval(load, submitted ? 2000 : 5000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [load, submitted]);

  const start = useCallback(async () => {
    setBusy(true);
    setError('');
    try { setSession(await startPublicCheckout(token)); } catch (e: any) { setError(e.message || 'Could not start the payment.'); await load(); } finally { setBusy(false); }
  }, [token, load]);

  // Open the payment form straight away, so the wallet buttons and card fields are ready without an extra click.
  useEffect(() => {
    if (view?.payable && !session && !autoStarted.current) {
      autoStarted.current = true;
      void start();
    }
  }, [view?.payable, session, start]);

  async function completeSandbox() {
    setBusy(true);
    try { await sandboxComplete(token); } catch (e: any) { setError('Online card payment is not switched on yet. Please contact Comfort Chauffeurs.'); } finally { setBusy(false); await load(); }
  }

  const paid = view?.status === 'paid';
  useEffect(() => { if (paid) track('payment-received'); }, [paid]);

  return (
    <div className="public-light" style={{ minHeight: '70vh', background: '#F5F6F8' }}>
      <style>{'@keyframes ccspin { to { transform: rotate(360deg); } }'}</style>
      <div style={{ maxWidth: 480, margin: '0 auto', padding: '40px 16px 56px', fontFamily: 'Mulish, sans-serif', color: INK }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontFamily: 'Taviraj, serif', fontSize: '1.35rem', letterSpacing: '0.02em' }}>Comfort Chauffeurs</div>
          <div style={{ color: MUTED, fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <Lock size={13} aria-hidden="true" /> Secure payment
          </div>
        </div>

        {error && !view && (
          <div role="alert" style={{ background: '#FFFFFF', border: `1px solid ${LINE}`, borderRadius: 14, padding: 22, textAlign: 'center' }}>{error}</div>
        )}

        {view && (
          <section style={{ background: '#FFFFFF', border: `1px solid ${LINE}`, borderRadius: 16, boxShadow: '0 8px 30px rgba(25,32,38,0.08)', overflow: 'hidden' }}>
            {/* Amount header */}
            <div style={{ background: INK, color: '#FFFFFF', padding: '22px 24px' }}>
              <div style={{ fontSize: '0.82rem', opacity: 0.8, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{paid ? 'Paid' : 'Amount to pay'}</div>
              <div style={{ fontSize: '2.3rem', fontWeight: 800, lineHeight: 1.15, margin: '4px 0 2px 0', color: GOLD }}>{gbp(view.amountPence)}</div>
              <div style={{ fontSize: '0.9rem', opacity: 0.85 }}>{view.for}</div>
            </div>

            <div style={{ padding: 24 }}>
              {view.message && !paid && <p role="status" style={{ margin: '0 0 18px 0', color: MUTED, fontSize: '0.9rem' }}>{view.message}</p>}

              {paid && (
                <div role="status" style={{ textAlign: 'center', padding: '8px 0 4px 0' }}>
                  <CheckCircle2 size={44} color="#16A34A" aria-hidden="true" />
                  <p style={{ fontWeight: 800, fontSize: '1.1rem', margin: '10px 0 4px 0' }}>Payment received</p>
                  <p style={{ margin: 0, color: MUTED, fontSize: '0.9rem' }}>Thank you. A receipt has been sent to you.</p>
                </div>
              )}

              {view.payable && !session && !error && (
                <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '18px 0', color: MUTED }}>
                  <span style={spin} aria-hidden="true" /> Preparing your secure payment...
                </div>
              )}
              {view.payable && !session && error && (
                <button
                  type="button" onClick={start} disabled={busy}
                  style={{ width: '100%', padding: '14px 18px', border: `1px solid ${GOLD_DARK}`, borderRadius: 10, background: GOLD, color: INK, fontFamily: 'inherit', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}
                >
                  {busy ? 'Starting...' : 'Try again'}
                </button>
              )}

              {view.payable && session && session.provider === 'stripe' && (
                session.clientSecret && session.publishableKey ? (
                  submitted ? (
                    <div role="status" style={{ textAlign: 'center', padding: '10px 0' }}>
                      <span style={{ ...spin, width: 26, height: 26 }} aria-hidden="true" />
                      <p style={{ fontWeight: 800, margin: '12px 0 4px 0' }}>Confirming your payment</p>
                      <p style={{ margin: 0, color: MUTED, fontSize: '0.9rem' }}>Thank you. Your payment has been sent to your bank. This usually takes a few seconds. Please keep this page open.</p>
                    </div>
                  ) : (
                    <Elements stripe={stripeFor(session.publishableKey)} options={{ clientSecret: session.clientSecret, appearance }}>
                      <CardForm amountPence={view.amountPence} onSubmitted={() => { track('payment-submitted'); setSubmitted(true); }} />
                    </Elements>
                  )
                ) : (
                  <p role="alert">Card payments are not available just now. Please contact Comfort Chauffeurs.</p>
                )
              )}

              {view.payable && session && session.provider !== 'stripe' && (
                <div>
                  <p style={{ fontSize: '0.9rem' }}>Your card details are entered on the payment provider&apos;s own secure page. This test version has no real provider connected yet.</p>
                  <button onClick={completeSandbox} disabled={busy} className="btn" style={{ width: '100%', padding: 12 }}>{busy ? 'Working...' : 'Test only: simulate a successful payment'}</button>
                  <p style={{ fontSize: '0.8rem', color: MUTED }}>Returning to this page does not complete the payment. We confirm it once the provider tells us it was taken.</p>
                </div>
              )}

              {error && view && (
                <div role="alert" style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '0.9rem' }}>{error}</div>
              )}

              {!paid && <TrustRow />}

              <p style={{ fontSize: '0.78rem', color: MUTED, textAlign: 'center', margin: '14px 0 0 0' }}>
                This payment link is valid until {new Date(view.expiresAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.
              </p>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
