-- ====================================================================
-- COMFORT CHAUFFEURS — PHASE 6 DATABASE SCHEMA MIGRATION
-- Finance, Customer Payments, Invoicing, Refunds, Settlements, Accounting
-- ====================================================================

-- 1. PRICING RULES (Versioned Configurable Rules)
CREATE TABLE IF NOT EXISTS pricing_rule_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_code VARCHAR(50) UNIQUE NOT NULL,
  service_type VARCHAR(50) NOT NULL, -- 'point-to-point', 'airport-pickup', 'airport-dropoff', 'hourly-hire', 'event'
  vehicle_category VARCHAR(50) NOT NULL, -- 'executive', 'luxury', 'mpv', 'first_class'
  base_fee_pence INTEGER NOT NULL DEFAULT 0,
  minimum_hours INTEGER NOT NULL DEFAULT 0,
  hourly_rate_pence INTEGER NOT NULL DEFAULT 0,
  per_mile_pence INTEGER NOT NULL DEFAULT 0,
  per_stop_fee_pence INTEGER NOT NULL DEFAULT 0,
  waiting_per_hour_pence INTEGER NOT NULL DEFAULT 0,
  airport_pickup_surcharge_pence INTEGER NOT NULL DEFAULT 0,
  night_surcharge_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  rules_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pricing_rules_active ON pricing_rule_versions(service_type, vehicle_category, is_active);

-- 2. EXTEND BOOKINGS FOR PHASE 6 PAYMENT RECONCILIATION
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_status VARCHAR(50) NOT NULL DEFAULT 'unpaid'; -- 'unpaid', 'part_paid', 'paid', 'part_refunded', 'refunded', 'disputed'
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS total_paid_pence INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS total_refunded_pence INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS balance_due_pence INTEGER NOT NULL DEFAULT 0;

-- 3. PAYMENT ATTEMPTS (Idempotent Payment Intents)
CREATE TABLE IF NOT EXISTS payment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  revision_id UUID NULL REFERENCES itinerary_revisions(id) ON DELETE SET NULL,
  idempotency_key VARCHAR(255) UNIQUE NOT NULL,
  amount_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  payment_method VARCHAR(50) NOT NULL DEFAULT 'card', -- 'card', 'deposit', 'balance', 'account'
  payment_type VARCHAR(50) NOT NULL DEFAULT 'full', -- 'full', 'deposit', 'balance'
  status VARCHAR(50) NOT NULL DEFAULT 'pending', -- 'pending', 'processing', 'succeeded', 'failed', 'cancelled'
  external_reference VARCHAR(255) NULL, -- Stripe PaymentIntent ID
  client_secret VARCHAR(255) NULL,
  error_message TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_attempts_booking ON payment_attempts(booking_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_ext ON payment_attempts(external_reference);

-- 4. PAYMENT TRANSACTIONS (Authoritative Captured Transactions)
CREATE TABLE IF NOT EXISTS payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES payment_attempts(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  transaction_reference VARCHAR(255) UNIQUE NOT NULL, -- e.g. ch_test_... or txn_...
  amount_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  status VARCHAR(50) NOT NULL DEFAULT 'succeeded', -- 'authorized', 'captured', 'succeeded', 'failed', 'refunded', 'partially_refunded'
  card_brand VARCHAR(50) NULL,
  card_last4 VARCHAR(10) NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  raw_response JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_txns_booking ON payment_transactions(booking_id, status);

-- 5. PAYMENT ALLOCATIONS (Booking & Job Level Financial Splits)
CREATE TABLE IF NOT EXISTS payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id UUID NOT NULL REFERENCES payment_transactions(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  allocated_amount_pence INTEGER NOT NULL,
  allocation_type VARCHAR(50) NOT NULL DEFAULT 'job_service', -- 'deposit', 'job_service', 'standby', 'extras', 'cancellation_fee'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_alloc_booking ON payment_allocations(booking_id);
CREATE INDEX IF NOT EXISTS idx_payment_alloc_job ON payment_allocations(job_id);

-- 6. WEBHOOK EVENTS (Raw Signed Ingestion & Idempotent Processing)
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id VARCHAR(255) UNIQUE NOT NULL, -- e.g. evt_...
  event_type VARCHAR(100) NOT NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT true,
  processed BOOLEAN NOT NULL DEFAULT false,
  processed_at TIMESTAMPTZ NULL,
  payload JSONB NOT NULL,
  error_message TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_processed ON payment_webhook_events(processed, created_at ASC);

-- 7. CUSTOMER INVOICES (Immutable Versioned Invoices)
CREATE TABLE IF NOT EXISTS customer_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(100) UNIQUE NOT NULL, -- e.g. INV-2026-0001
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  revision_id UUID NULL REFERENCES itinerary_revisions(id) ON DELETE SET NULL,
  customer_id UUID NULL REFERENCES profiles(id) ON DELETE SET NULL,
  billing_name VARCHAR(255) NOT NULL,
  billing_email VARCHAR(255) NOT NULL,
  billing_address TEXT NULL,
  total_net_pence INTEGER NOT NULL,
  discount_pence INTEGER NOT NULL DEFAULT 0,
  tax_pence INTEGER NOT NULL DEFAULT 0,
  total_gross_pence INTEGER NOT NULL,
  paid_amount_pence INTEGER NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  status VARCHAR(50) NOT NULL DEFAULT 'issued', -- 'draft', 'issued', 'paid', 'partially_paid', 'credited', 'void'
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  paid_at TIMESTAMPTZ NULL,
  pdf_url VARCHAR(500) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_invoices_booking ON customer_invoices(booking_id);
CREATE INDEX IF NOT EXISTS idx_customer_invoices_customer ON customer_invoices(customer_id);

-- 8. CUSTOMER INVOICE LINES
CREATE TABLE IF NOT EXISTS customer_invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  item_type VARCHAR(50) NOT NULL DEFAULT 'vehicle_service',
  description VARCHAR(255) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_pence INTEGER NOT NULL,
  total_price_pence INTEGER NOT NULL,
  tax_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  tax_amount_pence INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_invoice_lines_inv ON customer_invoice_lines(invoice_id);

-- 9. CREDIT NOTES (Formal Immutable Adjustments to Invoices)
CREATE TABLE IF NOT EXISTS credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number VARCHAR(100) UNIQUE NOT NULL, -- e.g. CRN-2026-0001
  invoice_id UUID NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount_pence INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'issued',
  created_by UUID NOT NULL REFERENCES profiles(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_notes_inv ON credit_notes(invoice_id);

-- 10. FINANCIAL ADJUSTMENTS (General Ledger / Commercial Goodwill Adjustments)
CREATE TABLE IF NOT EXISTS financial_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  adjustment_type VARCHAR(50) NOT NULL, -- 'discount', 'fee', 'chargeback', 'goodwill', 'extra_waiting'
  amount_pence INTEGER NOT NULL,
  reason TEXT NOT NULL,
  approved_by UUID NOT NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. REFUND REQUESTS & PROCESSED REFUNDS
CREATE TABLE IF NOT EXISTS refund_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES payment_transactions(id) ON DELETE CASCADE,
  amount_pence INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'processed', 'failed'
  requested_by UUID NOT NULL REFERENCES profiles(id),
  reviewed_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_request_id UUID NULL REFERENCES refund_requests(id) ON DELETE SET NULL,
  transaction_id UUID NOT NULL REFERENCES payment_transactions(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  external_refund_id VARCHAR(255) UNIQUE NOT NULL, -- e.g. re_test_...
  amount_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  status VARCHAR(50) NOT NULL DEFAULT 'succeeded', -- 'succeeded', 'failed', 'pending'
  failure_reason TEXT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refunds_tx ON refunds(transaction_id);
CREATE INDEX IF NOT EXISTS idx_refunds_booking ON refunds(booking_id);

-- 12. EXTEND SETTLEMENT BATCHES & ADD SETTLEMENT ITEMS
ALTER TABLE settlement_batches ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) NOT NULL DEFAULT 'bacs_manual'; -- 'bacs_manual', 'stripe_connect_test'
ALTER TABLE settlement_batches ADD COLUMN IF NOT EXISTS external_batch_id VARCHAR(255) NULL;

CREATE TABLE IF NOT EXISTS settlement_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
  payable_id UUID NOT NULL REFERENCES payable_allocations(id) ON DELETE CASCADE,
  amount_pence INTEGER NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'included', -- 'included', 'paid', 'removed'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(batch_id, payable_id)
);

CREATE INDEX IF NOT EXISTS idx_settlement_items_batch ON settlement_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_settlement_items_payable ON settlement_items(payable_id);

-- Prevent double assignment of same payable in multiple active settlement batches
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_active_payable_settlement
ON settlement_items(payable_id)
WHERE status IN ('included', 'paid');

-- 13. PAYOUT ATTEMPTS
CREATE TABLE IF NOT EXISTS payout_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES settlement_batches(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  amount_pence INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'GBP',
  payout_method VARCHAR(50) NOT NULL DEFAULT 'bacs_manual',
  status VARCHAR(50) NOT NULL DEFAULT 'draft', -- 'draft', 'submitted', 'settled', 'failed'
  external_payout_id VARCHAR(255) NULL,
  released_by UUID NULL REFERENCES profiles(id),
  released_at TIMESTAMPTZ NULL,
  failure_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payout_attempts_batch ON payout_attempts(batch_id, status);
CREATE INDEX IF NOT EXISTS idx_payout_attempts_prov ON payout_attempts(provider_id);

-- 14. RECONCILIATION RUNS (General Ledger & Daily Balances)
CREATE TABLE IF NOT EXISTS reconciliation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_captured_pence BIGINT NOT NULL DEFAULT 0,
  total_refunded_pence BIGINT NOT NULL DEFAULT 0,
  total_settled_pence BIGINT NOT NULL DEFAULT 0,
  discrepancy_count INTEGER NOT NULL DEFAULT 0,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. OPTIONAL FLIGHT OBSERVATIONS
CREATE TABLE IF NOT EXISTS flight_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flight_number VARCHAR(50) NOT NULL,
  scheduled_arrival TIMESTAMPTZ NOT NULL,
  estimated_arrival TIMESTAMPTZ NULL,
  actual_arrival TIMESTAMPTZ NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'scheduled', -- 'scheduled', 'active', 'landed', 'diverted', 'cancelled'
  terminal VARCHAR(50) NULL,
  booking_id UUID NULL REFERENCES bookings(id) ON DELETE SET NULL,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flight_obs_flight ON flight_observations(flight_number, scheduled_arrival);

-- 16. SEED DEFAULT PRICING RULES (Point to point, Airport, Hourly)
INSERT INTO pricing_rule_versions (version_code, service_type, vehicle_category, base_fee_pence, minimum_hours, hourly_rate_pence, per_mile_pence, per_stop_fee_pence, waiting_per_hour_pence, airport_pickup_surcharge_pence, night_surcharge_percent, is_active)
VALUES
  ('2026-P2P-EXEC', 'point-to-point', 'executive', 9500, 0, 0, 350, 2500, 5000, 3500, 20.00, true),
  ('2026-P2P-LUX', 'point-to-point', 'luxury', 14500, 0, 0, 480, 3500, 7500, 4500, 20.00, true),
  ('2026-P2P-MPV', 'point-to-point', 'mpv', 13500, 0, 0, 450, 3000, 6500, 4000, 20.00, true),
  ('2026-P2P-FIRST', 'point-to-point', 'first_class', 18500, 0, 0, 600, 5000, 9500, 5500, 20.00, true),
  ('2026-HOURLY-EXEC', 'hourly-hire', 'executive', 0, 6, 6500, 0, 0, 6500, 0, 20.00, true),
  ('2026-HOURLY-LUX', 'hourly-hire', 'luxury', 0, 6, 9500, 0, 0, 9500, 0, 20.00, true),
  ('2026-HOURLY-MPV', 'hourly-hire', 'mpv', 0, 6, 8500, 0, 0, 8500, 0, 20.00, true),
  ('2026-HOURLY-FIRST', 'hourly-hire', 'first_class', 0, 6, 12500, 0, 0, 12500, 0, 20.00, true)
ON CONFLICT (version_code) DO NOTHING;
