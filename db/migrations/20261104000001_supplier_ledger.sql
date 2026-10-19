-- Dispatch Phase 7: customer collections and the supplier account ledger. Additive.
-- Balances are always calculated from the append-only journal (Phase 1). Nothing here stores a balance.

ALTER TABLE collection_declarations
  ADD COLUMN IF NOT EXISTS receipt_reference TEXT NULL,
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID NULL REFERENCES journal_entries(id),
  ADD COLUMN IF NOT EXISTS declared_by UUID NULL REFERENCES profiles(id);
ALTER TABLE collection_declarations DROP CONSTRAINT IF EXISTS collection_declarations_amount_pence_check;
ALTER TABLE collection_declarations ADD CONSTRAINT collection_declarations_amount_pence_check CHECK (amount_pence > 0);

ALTER TABLE settlement_allocations ADD COLUMN IF NOT EXISTS side VARCHAR(10) NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'settlement_allocations_side_chk') THEN
    ALTER TABLE settlement_allocations ADD CONSTRAINT settlement_allocations_side_chk CHECK (side IS NULL OR side IN ('owed', 'earned'));
  END IF;
END $$;

ALTER TABLE supplier_settlements
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID NULL REFERENCES journal_entries(id),
  ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS completed_by UUID NULL REFERENCES profiles(id),
  ADD COLUMN IF NOT EXISTS payment_link_url TEXT NULL;

-- Whether the supplier agreement allows what the company owes to be offset against what the supplier owes.
ALTER TABLE providers ADD COLUMN IF NOT EXISTS offset_permitted BOOLEAN NOT NULL DEFAULT FALSE;

-- Account holds: a held supplier receives no new work until a hold is released. History is kept.
CREATE TABLE IF NOT EXISTS supplier_account_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id),
  rule VARCHAR(20) NOT NULL CHECK (rule IN ('manual', 'overdue', 'limit')),
  reason TEXT NOT NULL,
  placed_by UUID NULL REFERENCES profiles(id),
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_by UUID NULL REFERENCES profiles(id),
  released_at TIMESTAMPTZ NULL,
  release_reason TEXT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_hold_one_active ON supplier_account_holds(provider_id) WHERE released_at IS NULL;
ALTER TABLE supplier_account_holds ENABLE ROW LEVEL SECURITY;

INSERT INTO business_settings (key, value) VALUES
  ('supplier_accounts', '{"overdueDays": 14, "holdLimitPence": 50000, "autoHold": false, "remittanceDueDays": 7}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- One declaration with the same phone event id is never stored twice, and one journal entry per source+key is guaranteed
-- by journal_entries.idempotency_key (unique).
