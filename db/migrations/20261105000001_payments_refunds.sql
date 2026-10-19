-- Dispatch Phase 8: cash, hosted payment links, receipts, reconciliation and the refund workflow. Additive.

-- ---------------------------------------------------------------------------------------------------
-- Payments: how each one was made, and a receipt number the customer can quote
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE payment_transactions
  ADD COLUMN IF NOT EXISTS method VARCHAR(20) NOT NULL DEFAULT 'card',
  ADD COLUMN IF NOT EXISTS provider VARCHAR(30) NOT NULL DEFAULT 'sandbox',
  ADD COLUMN IF NOT EXISTS receipt_number VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS link_id UUID NULL,
  ADD COLUMN IF NOT EXISTS needs_review TEXT NULL,
  ADD COLUMN IF NOT EXISTS recorded_by UUID NULL REFERENCES profiles(id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_transactions_method_chk') THEN
    ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_method_chk CHECK (method IN ('card', 'cash', 'bank_transfer'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_receipt_number ON payment_transactions(receipt_number) WHERE receipt_number IS NOT NULL;
CREATE SEQUENCE IF NOT EXISTS receipt_number_seq START 1000;
UPDATE payment_transactions SET receipt_number = 'RCT-' || to_char(created_at, 'YYYY') || '-' || nextval('receipt_number_seq') WHERE receipt_number IS NULL;

ALTER TABLE payment_attempts
  ADD COLUMN IF NOT EXISTS last_event_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS failure_reason TEXT NULL;

-- ---------------------------------------------------------------------------------------------------
-- Hosted payment links
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token VARCHAR(64) UNIQUE NOT NULL,
  purpose VARCHAR(30) NOT NULL CHECK (purpose IN ('customer_payment', 'supplier_remittance')),
  booking_id UUID NULL REFERENCES bookings(id),
  settlement_id UUID NULL REFERENCES supplier_settlements(id),
  attempt_id UUID NULL REFERENCES payment_attempts(id),
  amount_pence INTEGER NOT NULL CHECK (amount_pence > 0),
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paid', 'expired', 'cancelled', 'failed')),
  external_reference VARCHAR(120) NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  idempotency_key VARCHAR(120) UNIQUE NULL,
  paid_at TIMESTAMPTZ NULL,
  cancelled_reason TEXT NULL,
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((purpose = 'customer_payment' AND booking_id IS NOT NULL) OR (purpose = 'supplier_remittance' AND settlement_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_payment_links_booking ON payment_links(booking_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_links_external ON payment_links(external_reference) WHERE external_reference IS NOT NULL;
ALTER TABLE payment_links ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------------
-- Cash received by the company, and getting it to the bank
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cash_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id),
  transaction_id UUID NOT NULL REFERENCES payment_transactions(id),
  amount_pence INTEGER NOT NULL CHECK (amount_pence > 0),
  received_on DATE NOT NULL,
  received_by UUID NOT NULL REFERENCES profiles(id),
  receipt_reference VARCHAR(120) NULL,
  note TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'banked', 'voided')),
  banked_on DATE NULL,
  bank_reference VARCHAR(120) NULL,
  banked_by UUID NULL REFERENCES profiles(id),
  idempotency_key VARCHAR(120) UNIQUE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE cash_receipts ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------------
-- Provider reconciliation runs
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_by UUID NULL REFERENCES profiles(id),
  provider VARCHAR(30) NOT NULL DEFAULT 'sandbox',
  record_count INTEGER NOT NULL,
  matched INTEGER NOT NULL,
  mismatched INTEGER NOT NULL,
  missing_locally INTEGER NOT NULL,
  missing_at_provider INTEGER NOT NULL,
  detail JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE payment_reconciliations ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------------
-- Refunds: where the money originally went decides how it is returned
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE refund_requests ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE refunds ALTER COLUMN transaction_id DROP NOT NULL;
ALTER TABLE refunds ALTER COLUMN external_refund_id DROP NOT NULL;
ALTER TABLE refunds ALTER COLUMN processed_at DROP NOT NULL;
ALTER TABLE refund_requests
  ADD COLUMN IF NOT EXISTS job_id UUID NULL REFERENCES booking_jobs(id),
  ADD COLUMN IF NOT EXISTS collection_id UUID NULL REFERENCES collection_declarations(id),
  ADD COLUMN IF NOT EXISTS origin VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS method VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS approved_by UUID NULL REFERENCES profiles(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS rejected_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS evidence_reference TEXT NULL,
  ADD COLUMN IF NOT EXISTS supplier_liability VARCHAR(10) NOT NULL DEFAULT 'undecided',
  ADD COLUMN IF NOT EXISTS supplier_liability_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS liability_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS liability_decided_by UUID NULL REFERENCES profiles(id),
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_refund_requests_idem ON refund_requests(idempotency_key) WHERE idempotency_key IS NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refund_requests_source_chk') THEN
    ALTER TABLE refund_requests ADD CONSTRAINT refund_requests_source_chk CHECK (transaction_id IS NOT NULL OR collection_id IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refund_requests_liability_chk') THEN
    ALTER TABLE refund_requests ADD CONSTRAINT refund_requests_liability_chk CHECK (supplier_liability IN ('undecided', 'none', 'partial', 'full'));
  END IF;
END $$;
ALTER TABLE refunds
  ADD COLUMN IF NOT EXISTS collection_id UUID NULL REFERENCES collection_declarations(id),
  ADD COLUMN IF NOT EXISTS method VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID NULL REFERENCES journal_entries(id),
  ADD COLUMN IF NOT EXISTS customer_notified_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS credit_note_id UUID NULL REFERENCES credit_notes(id),
  ADD COLUMN IF NOT EXISTS supplier_adjustment_entry_id UUID NULL REFERENCES journal_entries(id);

INSERT INTO business_settings (key, value) VALUES
  ('refunds', '{"approvalThresholdPence": 5000, "evidenceRequiredForCash": true}'::jsonb),
  ('payment_links', '{"defaultExpiryHours": 72, "maxExpiryHours": 336}'::jsonb)
ON CONFLICT (key) DO NOTHING;
