-- Independent (external) chauffeurs drive their own awarded jobs, so they need a chauffeur record without the company-only DBS and
-- medical dates; expenses get a decision trail so staff can approve, reject and reimburse them.
ALTER TABLE chauffeurs ALTER COLUMN dbs_check_expiry DROP NOT NULL;
ALTER TABLE chauffeurs ALTER COLUMN medical_check_expiry DROP NOT NULL;
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ NULL;
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS decision_note TEXT NULL;
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS reimbursed_at TIMESTAMPTZ NULL;
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS reimbursement_reference VARCHAR(100) NULL;
ALTER TABLE approved_expenses ADD COLUMN IF NOT EXISTS notes TEXT NULL;
