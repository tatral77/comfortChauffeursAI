-- Automatic payouts to chauffeurs through Stripe Connect.
ALTER TABLE providers
  ADD COLUMN IF NOT EXISTS stripe_account_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_payouts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS stripe_details_submitted BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS providers_stripe_account_uniq ON providers (stripe_account_id) WHERE stripe_account_id IS NOT NULL;

ALTER TABLE supplier_settlements
  ADD COLUMN IF NOT EXISTS stripe_transfer_id TEXT,
  ADD COLUMN IF NOT EXISTS payout_error TEXT;
