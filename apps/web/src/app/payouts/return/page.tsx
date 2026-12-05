export const metadata = { title: 'Payout setup | Comfort Chauffeurs', robots: { index: false } };

export default function PayoutReturn() {
  return (
    <main style={{ maxWidth: 520, margin: '15vh auto', padding: 24, textAlign: 'center', color: '#F3F4F6' }}>
      <h1 style={{ fontFamily: 'Taviraj, serif', color: '#D7B65D' }}>Thank you</h1>
      <p>Your payout details have been sent to Stripe. Go back to the Comfort Chauffeurs app and pull down on My Account to see that payouts are switched on.</p>
      <p style={{ color: '#9CA3AF', fontSize: '0.9rem' }}>If Stripe still needs something from you, the app will say so and let you carry on where you stopped.</p>
    </main>
  );
}
