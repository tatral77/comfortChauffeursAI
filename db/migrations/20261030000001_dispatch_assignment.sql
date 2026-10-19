-- Dispatch Phase 2: chauffeur availability, direct assignment with compensation, acknowledgement deadline and decline.
-- Additive only. Rollback notes are in docs/Dispatch_Phase2_Assignment.md.

ALTER TABLE chauffeurs
  ADD COLUMN IF NOT EXISTS availability_status VARCHAR(20) NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS availability_note TEXT NULL,
  ADD COLUMN IF NOT EXISTS unavailable_until TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS availability_updated_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS service_areas JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chauffeurs_availability_status_chk') THEN
    ALTER TABLE chauffeurs ADD CONSTRAINT chauffeurs_availability_status_chk
      CHECK (availability_status IN ('available', 'unavailable'));
  END IF;
END $$;

-- How the chauffeur is engaged. A salaried company chauffeur is never treated as an external payable supplier.
ALTER TABLE chauffeurs ADD COLUMN IF NOT EXISTS engagement VARCHAR(20) NOT NULL DEFAULT 'company';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chauffeurs_engagement_chk') THEN
    ALTER TABLE chauffeurs ADD CONSTRAINT chauffeurs_engagement_chk CHECK (engagement IN ('company', 'supplier'));
  END IF;
END $$;
UPDATE chauffeurs c SET engagement = 'supplier'
WHERE engagement = 'company'
  AND EXISTS (SELECT 1 FROM role_memberships rm WHERE rm.user_id = c.user_id AND rm.role = 'external_chauffeur');

-- Compensation is recorded per assignment. A salaried company chauffeur is NOT an external payable supplier.
ALTER TABLE assignments
  ADD COLUMN IF NOT EXISTS compensation_type VARCHAR(20) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS compensation_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS compensation_notes TEXT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assignments_compensation_chk') THEN
    ALTER TABLE assignments ADD CONSTRAINT assignments_compensation_chk CHECK (
      compensation_type IN ('none', 'salaried', 'per_job', 'supplier_fee')
      AND (compensation_pence IS NULL OR compensation_pence >= 0)
      AND (compensation_type IN ('none', 'salaried') OR compensation_pence IS NOT NULL)
    );
  END IF;
END $$;

-- The old UNIQUE (job_id, status) allowed only one released/declined row per job, so a job could not keep a full history
-- (two declines, or a reassignment after a release, failed). The partial index below replaces it: one LIVE assignment per job.
ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_job_id_status_key;

-- At most one live assignment per job (two admins cannot both win).
CREATE UNIQUE INDEX IF NOT EXISTS uq_assignments_one_live_per_job
  ON assignments(job_id) WHERE status IN ('assigned', 'acknowledged');

CREATE INDEX IF NOT EXISTS idx_assignments_ack_due ON assignments(acknowledgement_due_at)
  WHERE status = 'assigned' AND acknowledgement_due_at IS NOT NULL;

-- Configurable dispatch settings (minutes). Stored in business_settings so no new table is needed.
INSERT INTO business_settings (key, value) VALUES
  ('dispatch', '{"acknowledgementMinutes": 30, "bufferBeforeMinutes": 45, "bufferAfterMinutes": 45}'::jsonb)
ON CONFLICT (key) DO NOTHING;
