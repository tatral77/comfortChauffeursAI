-- External chauffeur marketplace rules: favourites, several model groups per job, included charges, counter offers,
-- expense cover and the "all expenses entered" confirmation before completion.

-- A favourite is a property of the chauffeur (partner), not of one group: it gives early access in every eligible group.
ALTER TABLE providers ADD COLUMN IF NOT EXISTS is_favourite BOOLEAN NOT NULL DEFAULT FALSE;

-- Memberships created and removed automatically from approved vehicles are marked, so staff decisions are never overridden.
ALTER TABLE dispatch_group_members ADD COLUMN IF NOT EXISTS auto_managed BOOLEAN NOT NULL DEFAULT FALSE;

-- One group per vehicle model (case and punctuation ignored). Existing duplicates are left alone: the service blocks new ones.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM dispatch_groups WHERE vehicle_model IS NOT NULL
    GROUP BY LOWER(REGEXP_REPLACE(COALESCE(vehicle_make, '') || vehicle_model, '[^a-zA-Z0-9]', '', 'g')) HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_dispatch_groups_model
      ON dispatch_groups (LOWER(REGEXP_REPLACE(COALESCE(vehicle_make, '') || vehicle_model, '[^a-zA-Z0-9]', '', 'g')))
      WHERE vehicle_model IS NOT NULL;
  END IF;
END $$;

-- A job can be published to several model groups at once. opportunities.group_id stays as the first (primary) group.
CREATE TABLE IF NOT EXISTS opportunity_groups (
  opportunity_id UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES dispatch_groups(id),
  PRIMARY KEY (opportunity_id, group_id)
);
INSERT INTO opportunity_groups (opportunity_id, group_id)
SELECT id, group_id FROM opportunities WHERE group_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- What the published chauffeur rate already covers. Shown before applying and kept with the agreed terms.
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS include_congestion_charge BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS include_parking BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS include_tolls BOOLEAN NOT NULL DEFAULT FALSE;

-- An application at a different rate from the published one is a counter offer.
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS is_counter BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE supplier_quotations ADD COLUMN IF NOT EXISTS published_rate_pence INTEGER NULL;

-- Expenses: the date incurred, and whether the agreed rate already covers the cost (then it adds nothing to the payout).
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS expense_date DATE NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS covered_by_rate BOOLEAN NOT NULL DEFAULT FALSE;

-- The chauffeur confirms before completing that every expense is entered, or that there were none.
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS expenses_confirmation VARCHAR(20) NULL
  CHECK (expenses_confirmation IS NULL OR expenses_confirmation IN ('entered', 'none'));
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS expenses_confirmed_at TIMESTAMPTZ NULL;
