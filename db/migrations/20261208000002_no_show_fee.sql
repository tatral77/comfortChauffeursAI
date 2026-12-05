-- No-show billing: staff decide the fee for a passenger no-show (the full fare by default, reduced, or waived).
-- A reduction or waiver writes the difference off the booking, so "still to pay" and payment links use the agreed fee.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fare_adjustment_pence INTEGER NOT NULL DEFAULT 0 CHECK (fare_adjustment_pence <= 0);
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS no_show_decision VARCHAR(12) NULL CHECK (no_show_decision IS NULL OR no_show_decision IN ('charge_full', 'reduce', 'waive'));
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS no_show_fee_pence INTEGER NULL CHECK (no_show_fee_pence IS NULL OR no_show_fee_pence >= 0);
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS no_show_reason TEXT NULL;
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS no_show_decided_by UUID NULL REFERENCES profiles(id);
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS no_show_decided_at TIMESTAMPTZ NULL;
