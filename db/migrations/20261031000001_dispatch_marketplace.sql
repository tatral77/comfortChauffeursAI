-- Dispatch Phase 3: external dispatch groups, preferred suppliers and the in-app opportunity marketplace.
-- Additive. Rollback notes are in docs/Dispatch_Phase3_Marketplace.md.

-- ---------------------------------------------------------------------------------------------------
-- 1. Small additions to the Phase 1 tables
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS short_code VARCHAR(12) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_opportunities_short_code ON opportunities(short_code) WHERE short_code IS NOT NULL;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS withdrawn_reason TEXT NULL;
ALTER TABLE opportunity_recipients ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ NULL;

-- Seconds a supplier may still see the "Assigned" card after an award (business_settings.dispatch.awardedCardMinutes).
UPDATE business_settings
SET value = value || '{"awardedCardMinutes": 5}'::jsonb
WHERE key = 'dispatch' AND NOT (value ? 'awardedCardMinutes');

-- ---------------------------------------------------------------------------------------------------
-- 2. Dispatch state follows open opportunities and supplier awards
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION refresh_offered_state(jid UUID) RETURNS void AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM offers WHERE job_id = jid AND status = 'pending')
     OR EXISTS (SELECT 1 FROM opportunities WHERE job_id = jid AND status = 'open') THEN
    UPDATE booking_jobs SET dispatch_state = 'offered_externally'
    WHERE id = jid AND dispatch_state IN ('unassigned', 'reassignment_required');
  ELSE
    UPDATE booking_jobs SET dispatch_state = 'unassigned'
    WHERE id = jid AND dispatch_state = 'offered_externally';
  END IF;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_dispatch_state_from_offers() RETURNS trigger AS $$
BEGIN
  PERFORM refresh_offered_state(COALESCE(NEW.job_id, OLD.job_id));
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_dispatch_state_from_opportunities() RETURNS trigger AS $$
BEGIN
  PERFORM refresh_offered_state(COALESCE(NEW.job_id, OLD.job_id));
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_opportunities_dispatch_state ON opportunities;
CREATE TRIGGER trg_opportunities_dispatch_state AFTER INSERT OR UPDATE OF status OR DELETE ON opportunities
  FOR EACH ROW EXECUTE FUNCTION sync_dispatch_state_from_opportunities();

-- A job given to a supplier (assigned_provider_id) counts as assigned, even before named resources are chosen.
CREATE OR REPLACE FUNCTION sync_job_dispatch_state() RETURNS trigger AS $$
BEGIN
  IF NEW.assigned_status = 'assigned' OR NEW.assigned_provider_id IS NOT NULL THEN
    NEW.dispatch_state := 'assigned';
  ELSIF TG_OP = 'UPDATE' AND OLD.dispatch_state = 'assigned' AND NEW.assigned_status <> 'assigned' AND NEW.assigned_provider_id IS NULL THEN
    IF NEW.dispatch_state = 'assigned' THEN NEW.dispatch_state := 'unassigned'; END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_job_dispatch_state ON booking_jobs;
CREATE TRIGGER trg_sync_job_dispatch_state BEFORE INSERT OR UPDATE OF assigned_status, assigned_provider_id, dispatch_state ON booking_jobs
  FOR EACH ROW EXECUTE FUNCTION sync_job_dispatch_state();

UPDATE booking_jobs SET dispatch_state = 'assigned'
WHERE assigned_provider_id IS NOT NULL AND dispatch_state <> 'assigned';

-- ---------------------------------------------------------------------------------------------------
-- 3. Assignment closes the opportunity immediately, whichever code path made it
-- ---------------------------------------------------------------------------------------------------
-- Direct assignment, a supplier award, an old-style offer acceptance or a cancellation all end the live opportunity inside
-- the same transaction, so a stale screen can never accept or quote afterwards.
CREATE OR REPLACE FUNCTION close_opportunities_on_assignment() RETURNS trigger AS $$
DECLARE mins INTEGER;
BEGIN
  IF NEW.is_cancelled THEN
    UPDATE opportunities SET status = 'withdrawn', withdrawn_reason = COALESCE(withdrawn_reason, 'The booking was cancelled'), updated_at = NOW()
    WHERE job_id = NEW.id AND status IN ('draft', 'open');
    RETURN NULL;
  END IF;

  IF NEW.assigned_status = 'assigned' OR NEW.assigned_provider_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM opportunities WHERE job_id = NEW.id AND status IN ('draft', 'open')) THEN
      RETURN NULL;
    END IF;
    SELECT COALESCE((value ->> 'awardedCardMinutes')::int, 5) INTO mins FROM business_settings WHERE key = 'dispatch';
    mins := COALESCE(mins, 5);

    UPDATE opportunity_recipients r
    SET awarded_card_until = NOW() + make_interval(mins => mins)
    FROM opportunities o
    WHERE r.opportunity_id = o.id AND o.job_id = NEW.id AND o.status IN ('draft', 'open');

    UPDATE supplier_quotations q
    SET status = 'rejected', decision_reason = COALESCE(q.decision_reason, 'The job was assigned'), decided_at = NOW(), updated_at = NOW()
    FROM opportunities o
    WHERE q.opportunity_id = o.id AND o.job_id = NEW.id AND o.status IN ('draft', 'open') AND q.status IN ('submitted', 'revised');

    UPDATE opportunities
    SET status = 'awarded', awarded_at = NOW(), updated_at = NOW(),
        awarded_provider_id = COALESCE(NEW.assigned_provider_id, awarded_provider_id)
    WHERE job_id = NEW.id AND status IN ('draft', 'open');
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_close_opportunities ON booking_jobs;
CREATE TRIGGER trg_close_opportunities AFTER UPDATE OF assigned_status, assigned_provider_id, is_cancelled ON booking_jobs
  FOR EACH ROW EXECUTE FUNCTION close_opportunities_on_assignment();

-- ---------------------------------------------------------------------------------------------------
-- 4. Starting dispatch groups (editable in the admin). Members are never added automatically without approval.
-- ---------------------------------------------------------------------------------------------------
INSERT INTO dispatch_groups (slug, name, description, vehicle_category, vehicle_make, vehicle_model) VALUES
  ('executive-saloon', 'Executive saloon', 'Executive saloon vehicles', 'Executive Saloon', NULL, NULL),
  ('luxury-saloon', 'Luxury saloon', 'Luxury saloon vehicles', 'Luxury Saloon', NULL, NULL),
  ('mpv', 'MPV', 'People carriers and luxury MPVs', 'MPV', NULL, NULL),
  ('mercedes-e-class', 'Mercedes-Benz E-Class', NULL, NULL, 'Mercedes-Benz', 'E-Class'),
  ('mercedes-s-class', 'Mercedes-Benz S-Class', NULL, NULL, 'Mercedes-Benz', 'S-Class'),
  ('mercedes-v-class', 'Mercedes-Benz V-Class', NULL, NULL, 'Mercedes-Benz', 'V-Class')
ON CONFLICT (slug) DO NOTHING;
