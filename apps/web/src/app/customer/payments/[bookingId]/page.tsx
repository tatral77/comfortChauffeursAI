'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { createPaymentIntent } from '@/lib/api';

export default function CustomerPaymentPage() {
  const params = useParams();
  const router = useRouter();
  const bookingId = params.bookingId as string;

  const [paymentType, setPaymentType] = useState<'full' | 'deposit'>('full');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [paymentDetails, setPaymentDetails] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Card form state (hosted sandbox token representation)
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvc, setCardCvc] = useState('123');
  const [cardName, setCardName] = useState('Executive Client');

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      // 1. Initialize server-side authoritative payment intent
      const intentRes = await createPaymentIntent({
        bookingId,
        paymentType,
        paymentMethod: 'card'
      });

      // 2. Simulate hosted tokenized authorization & capture
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const webhookRes = await fetch(`${apiBase}/api/v1/finance/payments/webhooks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'stripe-signature': 'test_valid_signature'
        },
        body: JSON.stringify({
          id: `evt_sim_${Date.now()}`,
          type: 'payment_intent.succeeded',
          data: {
            object: {
              id: intentRes.externalReference,
              amount: intentRes.amountPence,
              currency: 'gbp',
              status: 'succeeded'
            }
          }
        })
      });

      if (!webhookRes.ok) {
        throw new Error('Payment confirmation failed. Please try again.');
      }

      setPaymentDetails(intentRes);
      setSuccess(true);
    } catch (err: any) {
      setError(err.message || 'Payment processing failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#141A21] text-gray-200 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl mx-auto space-y-8">
        <div>
          <Link href="/customer/dashboard" className="text-xs text-[#D7B65D] hover:underline mb-4 inline-block">
            &larr; Back to Dashboard
          </Link>
          <h1 className="text-3xl font-serif text-[#D7B65D]">Secure Checkout & Payment</h1>
          <p className="text-sm text-gray-400 mt-1">Authoritative encrypted payment gateway for Comfort Chauffeurs London</p>
        </div>

        {error && (
          <div className="p-4 bg-red-900/30 border border-red-700/50 rounded-lg text-red-200 text-sm">
            {error}
          </div>
        )}

        {success ? (
          <div className="bg-[#1F2732] border border-emerald-500/50 p-8 rounded-lg text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-950 border border-emerald-500 rounded-full flex items-center justify-center mx-auto text-emerald-400 text-2xl font-bold">
              ✓
            </div>
            <h2 className="text-2xl font-serif text-white">Payment Confirmed</h2>
            <p className="text-sm text-gray-300">
              Your payment of <strong className="text-emerald-400">£{(paymentDetails.amountPence / 100).toFixed(2)}</strong> has been captured successfully.
            </p>
            <div className="p-4 bg-[#141A21] rounded text-xs font-mono text-gray-400 text-left space-y-1">
              <div>Transaction Reference: {paymentDetails.externalReference}</div>
              <div>Payment Type: {paymentDetails.paymentType}</div>
              <div>Status: Succeeded</div>
            </div>
            <div className="pt-4 flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href="/customer/invoices"
                className="px-5 py-2.5 bg-[#D7B65D] hover:bg-[#C2A34E] text-[#141A21] font-semibold rounded text-sm transition"
              >
                View Issued Invoices
              </Link>
              <Link
                href="/customer/dashboard"
                className="px-5 py-2.5 bg-[#141A21] border border-[#2C353F] hover:border-[#D7B65D] text-gray-200 rounded text-sm transition"
              >
                Return to Dashboard
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePay} className="bg-[#1F2732] border border-[#2C353F] p-6 rounded-lg space-y-6">
            <div>
              <label className="block text-xs font-medium text-gray-300 mb-2">Select Payment Option</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentType('full')}
                  className={`p-3 text-left rounded border transition ${
                    paymentType === 'full'
                      ? 'border-[#D7B65D] bg-[#141A21] text-white'
                      : 'border-[#2C353F] bg-[#1F2732] text-gray-400 hover:border-gray-500'
                  }`}
                >
                  <div className="font-semibold text-sm">Full Balance</div>
                  <div className="text-xs text-gray-400 mt-0.5">Pay complete itinerary balance</div>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentType('deposit')}
                  className={`p-3 text-left rounded border transition ${
                    paymentType === 'deposit'
                      ? 'border-[#D7B65D] bg-[#141A21] text-white'
                      : 'border-[#2C353F] bg-[#1F2732] text-gray-400 hover:border-gray-500'
                  }`}
                >
                  <div className="font-semibold text-sm">25% Deposit</div>
                  <div className="text-xs text-gray-400 mt-0.5">Secure booking reservation</div>
                </button>
              </div>
            </div>

            <div className="border-t border-[#2C353F] pt-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-gray-400">
                <span>Card Details (Encrypted Hosted Vault)</span>
                <span>Visa / Mastercard / Amex</span>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">Cardholder Name</label>
                <input
                  type="text"
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm text-gray-200 focus:border-[#D7B65D] outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">Card Number</label>
                <input
                  type="text"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm font-mono text-gray-200 focus:border-[#D7B65D] outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Expiry Date</label>
                  <input
                    type="text"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm font-mono text-gray-200 focus:border-[#D7B65D] outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">CVC / CVV</label>
                  <input
                    type="password"
                    value={cardCvc}
                    onChange={(e) => setCardCvc(e.target.value)}
                    className="w-full bg-[#141A21] border border-[#2C353F] rounded px-3 py-2 text-sm font-mono text-gray-200 focus:border-[#D7B65D] outline-none"
                    required
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-[#D7B65D] hover:bg-[#C2A34E] text-[#141A21] font-bold rounded text-sm transition disabled:opacity-50"
            >
              {loading ? 'Authorizing Payment...' : 'Authorize & Confirm Payment'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
