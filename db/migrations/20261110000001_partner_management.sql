-- Partner (supplier) management: why and when a partner's status last changed.
ALTER TABLE providers ADD COLUMN IF NOT EXISTS status_reason TEXT NULL;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ NULL;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS status_changed_by UUID NULL REFERENCES profiles(id);
