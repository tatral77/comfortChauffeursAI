-- How the customer chose to pay after booking: by card now, a payment link emailed to them, cash to the chauffeur or office, or later.
-- Cash and "later" are what the office needs to follow up; the other two are paid through Stripe.
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS payment_preference VARCHAR(10) NULL CHECK (payment_preference IN ('card', 'link', 'cash', 'later')),
  ADD COLUMN IF NOT EXISTS payment_preference_at TIMESTAMPTZ NULL;
