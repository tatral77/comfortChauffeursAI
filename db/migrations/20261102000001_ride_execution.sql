-- Dispatch Phase 5: ride execution audit trail and waiting sessions. Additive.

-- Ride events can now carry the phone's unique event id (duplicates are ignored) and an order/timing review flag.
ALTER TABLE service_events
  ADD COLUMN IF NOT EXISTS client_event_id UUID NULL,
  ADD COLUMN IF NOT EXISTS review_flag TEXT NULL,
  ADD COLUMN IF NOT EXISTS assignment_id UUID NULL REFERENCES assignments(id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_service_events_client_event ON service_events(client_event_id) WHERE client_event_id IS NOT NULL;

-- Every history row records the assignment, the note/reason and the event id.
CREATE OR REPLACE FUNCTION record_ride_status_history() RETURNS trigger AS $$
DECLARE prev VARCHAR(40); uid UUID; aid UUID;
BEGIN
  SELECT new_status INTO prev FROM ride_status_history WHERE job_id = NEW.job_id ORDER BY occurred_at DESC, created_at DESC LIMIT 1;
  SELECT user_id INTO uid FROM chauffeurs WHERE id = NEW.chauffeur_id;
  aid := NEW.assignment_id;
  IF aid IS NULL THEN
    SELECT id INTO aid FROM assignments WHERE job_id = NEW.job_id AND status IN ('assigned', 'acknowledged') ORDER BY assigned_at DESC LIMIT 1;
  END IF;
  INSERT INTO ride_status_history (job_id, assignment_id, previous_status, new_status, actor_user_id, source, occurred_at, received_at, location_lat, location_lng, reason, client_event_id)
  VALUES (NEW.job_id, aid, prev, NEW.event_type, uid, 'service_event', NEW.occurred_at, COALESCE(NEW.received_at, NOW()), NEW.location_lat, NEW.location_lng, NEW.notes, NEW.client_event_id);
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Waiting sessions: who, which rule, and what was proposed, approved, disputed or corrected.
ALTER TABLE waiting_sessions
  ADD COLUMN IF NOT EXISTS chauffeur_id UUID NULL REFERENCES chauffeurs(id),
  ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NULL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  ADD COLUMN IF NOT EXISTS allowance_applied_minutes INTEGER NULL,
  ADD COLUMN IF NOT EXISTS rule_snapshot JSONB NULL,
  ADD COLUMN IF NOT EXISTS end_client_event_id UUID NULL,
  ADD COLUMN IF NOT EXISTS waived BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS dispute_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS approved_by UUID NULL REFERENCES profiles(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS start_received_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS end_received_at TIMESTAMPTZ NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_waiting_end_event ON waiting_sessions(end_client_event_id) WHERE end_client_event_id IS NOT NULL;

-- Default waiting rule for jobs without one. Zero rates mean "no charge until an administrator sets a rate".
INSERT INTO business_settings (key, value) VALUES
  ('waiting', '{"freeAllowanceMinutes": 0, "allowanceScope": "per_job", "customerRatePenceHour": 0, "supplierRatePenceHour": 0, "billingIncrementMinutes": 15, "rounding": "up", "maxCustomerChargePence": null, "requiresApproval": true}'::jsonb)
ON CONFLICT (key) DO NOTHING;
