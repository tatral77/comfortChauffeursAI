-- Dispatch Phase 4: supplier quotations, comparison and the award record. Additive.
-- The agreed supplier price lives on the job as a SEPARATE field: it never touches the customer fare or quote.
ALTER TABLE booking_jobs
  ADD COLUMN IF NOT EXISTS agreed_supplier_price_pence INTEGER NULL CHECK (agreed_supplier_price_pence IS NULL OR agreed_supplier_price_pence >= 0),
  ADD COLUMN IF NOT EXISTS agreed_terms JSONB NULL,
  ADD COLUMN IF NOT EXISTS nomination_due_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS nomination_alerted_at TIMESTAMPTZ NULL;

-- A company awarded a job without a named driver is "supplier awarded, driver pending" until nominated.
UPDATE business_settings
SET value = value || '{"nominationMinutesBeforePickup": 240}'::jsonb
WHERE key = 'dispatch' AND NOT (value ? 'nominationMinutesBeforePickup');

CREATE INDEX IF NOT EXISTS idx_booking_jobs_nomination ON booking_jobs(nomination_due_at)
  WHERE nomination_due_at IS NOT NULL AND nomination_alerted_at IS NULL;
