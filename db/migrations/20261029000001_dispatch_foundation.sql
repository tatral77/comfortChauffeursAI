-- Dispatch, supplier marketplace and supplier account foundation (Phase 1 of the dispatch brief).
-- Additive only: no existing column is dropped or renamed, and no financial balance is created.
-- Rollback notes are in docs/Dispatch_Foundation_Rollout.md.

-- =====================================================================================================
-- 1. Separate state models
-- =====================================================================================================
-- Dispatch state (who is going to do the job) is kept apart from ride execution state (booking_jobs.service_status)
-- and from the supplier commitment state.
ALTER TABLE booking_jobs
  ADD COLUMN IF NOT EXISTS dispatch_state VARCHAR(30) NOT NULL DEFAULT 'unassigned',
  ADD COLUMN IF NOT EXISTS acknowledgement_due_at TIMESTAMPTZ NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_jobs_dispatch_state_chk') THEN
    ALTER TABLE booking_jobs ADD CONSTRAINT booking_jobs_dispatch_state_chk
      CHECK (dispatch_state IN ('unassigned', 'offered_externally', 'assigned', 'reassignment_required'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_booking_jobs_dispatch_state ON booking_jobs(dispatch_state, pickup_at);

-- Backfill from the existing fields.
UPDATE booking_jobs SET dispatch_state = 'assigned'
WHERE assigned_status = 'assigned' AND dispatch_state <> 'assigned';
UPDATE booking_jobs j SET dispatch_state = 'offered_externally'
WHERE j.assigned_status <> 'assigned'
  AND EXISTS (SELECT 1 FROM offers o WHERE o.job_id = j.id AND o.status = 'pending')
  AND j.dispatch_state = 'unassigned';

ALTER TABLE assignments
  ADD COLUMN IF NOT EXISTS acknowledgement_due_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS declined_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS decline_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS override_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS override_by UUID NULL REFERENCES profiles(id);

-- Keep dispatch_state consistent with the fields the existing code already maintains.
CREATE OR REPLACE FUNCTION sync_job_dispatch_state() RETURNS trigger AS $$
BEGIN
  IF NEW.assigned_status = 'assigned' THEN
    NEW.dispatch_state := 'assigned';
  ELSIF TG_OP = 'UPDATE' AND OLD.dispatch_state = 'assigned' AND NEW.assigned_status <> 'assigned' THEN
    -- released: back to the pool unless a declined/timed-out assignment explicitly asked for reassignment
    IF NEW.dispatch_state = 'assigned' THEN NEW.dispatch_state := 'unassigned'; END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_job_dispatch_state ON booking_jobs;
CREATE TRIGGER trg_sync_job_dispatch_state BEFORE INSERT OR UPDATE OF assigned_status, dispatch_state ON booking_jobs
  FOR EACH ROW EXECUTE FUNCTION sync_job_dispatch_state();

-- An open (pending) offer marks an unassigned job as offered externally; when none is left it returns to unassigned.
CREATE OR REPLACE FUNCTION sync_dispatch_state_from_offers() RETURNS trigger AS $$
DECLARE jid UUID;
BEGIN
  jid := COALESCE(NEW.job_id, OLD.job_id);
  IF EXISTS (SELECT 1 FROM offers WHERE job_id = jid AND status = 'pending') THEN
    UPDATE booking_jobs SET dispatch_state = 'offered_externally' WHERE id = jid AND dispatch_state = 'unassigned';
  ELSE
    UPDATE booking_jobs SET dispatch_state = 'unassigned' WHERE id = jid AND dispatch_state = 'offered_externally';
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_offers_dispatch_state ON offers;
CREATE TRIGGER trg_offers_dispatch_state AFTER INSERT OR UPDATE OF status OR DELETE ON offers
  FOR EACH ROW EXECUTE FUNCTION sync_dispatch_state_from_offers();

-- =====================================================================================================
-- 2. Ride status history (ride execution workflow audit trail)
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS ride_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  assignment_id UUID NULL REFERENCES assignments(id),
  previous_status VARCHAR(40) NULL,
  new_status VARCHAR(40) NOT NULL,
  actor_user_id UUID NULL REFERENCES profiles(id),
  source VARCHAR(30) NOT NULL DEFAULT 'service_event', -- service_event, admin_correction, system
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  location_lat NUMERIC(9,6) NULL,
  location_lng NUMERIC(9,6) NULL,
  reason TEXT NULL,
  client_event_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ride_status_history_job ON ride_status_history(job_id, occurred_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ride_status_history_event ON ride_status_history(client_event_id) WHERE client_event_id IS NOT NULL;

-- Backfill from the existing event log (previous status = the job's preceding event).
INSERT INTO ride_status_history (job_id, previous_status, new_status, actor_user_id, source, occurred_at, received_at, location_lat, location_lng)
SELECT e.job_id,
       LAG(e.event_type) OVER (PARTITION BY e.job_id ORDER BY e.occurred_at, e.created_at),
       e.event_type,
       c.user_id,
       'service_event',
       e.occurred_at,
       COALESCE(e.received_at, e.created_at),
       e.location_lat,
       e.location_lng
FROM service_events e
LEFT JOIN chauffeurs c ON c.id = e.chauffeur_id
WHERE NOT EXISTS (SELECT 1 FROM ride_status_history h WHERE h.job_id = e.job_id);

-- Every new service event is recorded in the history automatically.
CREATE OR REPLACE FUNCTION record_ride_status_history() RETURNS trigger AS $$
DECLARE prev VARCHAR(40); uid UUID;
BEGIN
  SELECT new_status INTO prev FROM ride_status_history WHERE job_id = NEW.job_id ORDER BY occurred_at DESC, created_at DESC LIMIT 1;
  SELECT user_id INTO uid FROM chauffeurs WHERE id = NEW.chauffeur_id;
  INSERT INTO ride_status_history (job_id, previous_status, new_status, actor_user_id, source, occurred_at, received_at, location_lat, location_lng)
  VALUES (NEW.job_id, prev, NEW.event_type, uid, 'service_event', NEW.occurred_at, COALESCE(NEW.received_at, NOW()), NEW.location_lat, NEW.location_lng);
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_record_ride_status_history ON service_events;
CREATE TRIGGER trg_record_ride_status_history AFTER INSERT ON service_events
  FOR EACH ROW EXECUTE FUNCTION record_ride_status_history();

-- =====================================================================================================
-- 3. Parent booking status is derived from its jobs
-- =====================================================================================================
-- Completing one vehicle must not complete a multi-vehicle booking. Rules (cancelled jobs ignored for progress):
--   all jobs cancelled                        -> cancelled
--   every active job completed                -> completed
--   any active job started (en route .. in progress) -> in_progress
--   some jobs cancelled, others still to do   -> partially_cancelled
-- 'requested' bookings are never promoted here (acceptance of a quotation confirms them); they can still become cancelled.
CREATE OR REPLACE FUNCTION recompute_booking_status(p_booking_id UUID) RETURNS TEXT AS $$
DECLARE
  cur TEXT; total INT; cancelled INT; active INT; done INT; started INT; nxt TEXT;
BEGIN
  SELECT status INTO cur FROM bookings WHERE id = p_booking_id;
  IF cur IS NULL THEN RETURN NULL; END IF;

  SELECT COUNT(*),
         COUNT(*) FILTER (WHERE is_cancelled OR service_status = 'cancelled'),
         COUNT(*) FILTER (WHERE NOT (is_cancelled OR service_status = 'cancelled')),
         COUNT(*) FILTER (WHERE NOT (is_cancelled OR service_status = 'cancelled') AND service_status = 'completed'),
         COUNT(*) FILTER (WHERE NOT (is_cancelled OR service_status = 'cancelled') AND service_status IN ('en_route', 'arrived', 'passenger_onboard', 'in_progress'))
    INTO total, cancelled, active, done, started
  FROM booking_jobs WHERE booking_id = p_booking_id;

  IF total = 0 THEN RETURN cur; END IF;

  IF active = 0 THEN
    nxt := 'cancelled';
  ELSIF cur = 'requested' THEN
    RETURN cur;
  ELSIF done = active THEN
    nxt := 'completed';
  ELSIF started > 0 THEN
    nxt := 'in_progress';
  ELSIF cancelled > 0 THEN
    nxt := 'partially_cancelled';
  ELSE
    nxt := CASE WHEN cur IN ('in_progress', 'completed') THEN 'confirmed' ELSE cur END;
  END IF;

  IF nxt <> cur THEN
    UPDATE bookings SET status = nxt, updated_at = NOW() WHERE id = p_booking_id;
  END IF;
  RETURN nxt;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_recompute_booking_status() RETURNS trigger AS $$
BEGIN
  PERFORM recompute_booking_status(NEW.booking_id);
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_booking_jobs_status ON booking_jobs;
CREATE TRIGGER trg_booking_jobs_status AFTER INSERT OR UPDATE OF service_status, is_cancelled ON booking_jobs
  FOR EACH ROW EXECUTE FUNCTION trg_recompute_booking_status();

-- Correct existing bookings whose jobs have finished but whose parent status was never updated.
SELECT recompute_booking_status(b.id) FROM bookings b WHERE b.status IN ('confirmed', 'partially_cancelled');

-- =====================================================================================================
-- 4. Dispatch groups and preferred suppliers / chauffeurs
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS dispatch_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT NULL,
  vehicle_category VARCHAR(100) NULL,
  vehicle_make VARCHAR(100) NULL,
  vehicle_model VARCHAR(100) NULL,
  service_area VARCHAR(120) NULL,
  auto_membership BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dispatch_group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES dispatch_groups(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'suspended', 'removed')),
  is_preferred BOOLEAN NOT NULL DEFAULT false,
  preference_rank INTEGER NULL,
  private_notes TEXT NULL, -- staff only; never returned to suppliers
  suspended_reason TEXT NULL,
  approved_by UUID NULL REFERENCES profiles(id),
  approved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, provider_id)
);
CREATE INDEX IF NOT EXISTS idx_dispatch_group_members_provider ON dispatch_group_members(provider_id, status);

CREATE TABLE IF NOT EXISTS preferred_chauffeurs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES dispatch_groups(id) ON DELETE CASCADE,
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id) ON DELETE CASCADE,
  preference_rank INTEGER NOT NULL DEFAULT 100,
  private_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, chauffeur_id)
);

-- =====================================================================================================
-- 5. External opportunities and supplier quotations (separate from CUSTOMER quotations in quote_versions)
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  group_id UUID NULL REFERENCES dispatch_groups(id),
  mode VARCHAR(30) NOT NULL CHECK (mode IN ('fixed_rate', 'request_for_quotation', 'target_price')),
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'awarded', 'expired', 'withdrawn')),
  offered_supplier_price_pence INTEGER NULL CHECK (offered_supplier_price_pence IS NULL OR offered_supplier_price_pence >= 0),
  target_price_pence INTEGER NULL CHECK (target_price_pence IS NULL OR target_price_pence >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  quotation_deadline TIMESTAMPTZ NULL,
  preferred_invite_until TIMESTAMPTZ NULL,
  acceptance_method VARCHAR(20) NOT NULL DEFAULT 'admin_approval' CHECK (acceptance_method IN ('admin_approval', 'first_accept')),
  customer_payment_collector VARCHAR(20) NOT NULL DEFAULT 'company' CHECK (customer_payment_collector IN ('company', 'supplier', 'mixed', 'to_be_confirmed')),
  public_summary JSONB NOT NULL DEFAULT '{}'::jsonb, -- the redacted view suppliers see before award
  awarded_quotation_id UUID NULL,
  awarded_provider_id UUID NULL REFERENCES providers(id),
  awarded_at TIMESTAMPTZ NULL,
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- A job can have at most one live opportunity at a time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_opportunities_live_per_job ON opportunities(job_id) WHERE status IN ('draft', 'open');
CREATE INDEX IF NOT EXISTS idx_opportunities_status ON opportunities(status, quotation_deadline);

CREATE TABLE IF NOT EXISTS opportunity_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  source VARCHAR(20) NOT NULL DEFAULT 'group' CHECK (source IN ('preferred', 'group', 'manual')),
  visible_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  viewed_at TIMESTAMPTZ NULL,
  awarded_card_until TIMESTAMPTZ NULL, -- the temporary "Assigned" card shown after award
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, provider_id)
);
CREATE INDEX IF NOT EXISTS idx_opportunity_recipients_provider ON opportunity_recipients(provider_id, opportunity_id);

CREATE TABLE IF NOT EXISTS supplier_quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES providers(id),
  status VARCHAR(20) NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'revised', 'withdrawn', 'accepted', 'rejected', 'expired')),
  current_revision INTEGER NOT NULL DEFAULT 1,
  net_price_pence INTEGER NOT NULL CHECK (net_price_pence >= 0),
  vat_pence INTEGER NOT NULL DEFAULT 0 CHECK (vat_pence >= 0),
  total_price_pence INTEGER NOT NULL CHECK (total_price_pence >= 0), -- always the comparable total, VAT included
  vat_status VARCHAR(20) NOT NULL DEFAULT 'unknown' CHECK (vat_status IN ('registered', 'not_registered', 'unknown')),
  proposed_vehicle_id UUID NULL REFERENCES physical_vehicles(id),
  proposed_chauffeur_id UUID NULL REFERENCES chauffeurs(id),
  availability_confirmed BOOLEAN NOT NULL DEFAULT false,
  included_waiting_minutes INTEGER NULL,
  included_distance_or_hours TEXT NULL,
  additional_charge_conditions TEXT NULL,
  notes TEXT NULL,
  expires_at TIMESTAMPTZ NULL,
  decision_reason TEXT NULL, -- why the quotation was chosen or rejected (visible to staff only)
  decided_by UUID NULL REFERENCES profiles(id),
  decided_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, provider_id)
);
CREATE INDEX IF NOT EXISTS idx_supplier_quotations_opportunity ON supplier_quotations(opportunity_id, status);

CREATE TABLE IF NOT EXISTS supplier_quotation_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id UUID NOT NULL REFERENCES supplier_quotations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  total_price_pence INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  changed_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (quotation_id, revision)
);

ALTER TABLE opportunities
  ADD CONSTRAINT opportunities_awarded_quotation_fk FOREIGN KEY (awarded_quotation_id) REFERENCES supplier_quotations(id);

-- =====================================================================================================
-- 6. Waiting charge rules and waiting sessions (an overlay on the ride status, several per job)
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS waiting_charge_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES booking_jobs(id) ON DELETE CASCADE,
  free_allowance_minutes INTEGER NOT NULL DEFAULT 0 CHECK (free_allowance_minutes >= 0),
  allowance_scope VARCHAR(20) NOT NULL DEFAULT 'per_job' CHECK (allowance_scope IN ('per_job', 'per_session')),
  customer_rate_pence_per_hour INTEGER NOT NULL DEFAULT 0 CHECK (customer_rate_pence_per_hour >= 0),
  supplier_rate_pence_per_hour INTEGER NOT NULL DEFAULT 0 CHECK (supplier_rate_pence_per_hour >= 0),
  billing_increment_minutes INTEGER NOT NULL DEFAULT 15 CHECK (billing_increment_minutes > 0),
  rounding VARCHAR(10) NOT NULL DEFAULT 'up' CHECK (rounding IN ('up', 'nearest', 'down')),
  max_customer_charge_pence INTEGER NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT true,
  version INTEGER NOT NULL DEFAULT 1,
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS waiting_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  assignment_id UUID NULL REFERENCES assignments(id),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NULL,
  reason VARCHAR(100) NULL,
  stop_reference VARCHAR(100) NULL,
  notes TEXT NULL,
  rule_version INTEGER NULL,
  billable_minutes INTEGER NULL,
  customer_charge_pence INTEGER NULL,
  supplier_compensation_pence INTEGER NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'approved', 'disputed', 'adjusted')),
  client_event_id UUID NULL, -- idempotency key from the phone (offline-safe)
  started_by UUID NULL REFERENCES profiles(id),
  ended_by UUID NULL REFERENCES profiles(id),
  adjusted_by UUID NULL REFERENCES profiles(id),
  adjustment_reason TEXT NULL,
  review_flag TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
-- Only one active waiting session per job; a repeated tap with the same event id cannot create a second.
CREATE UNIQUE INDEX IF NOT EXISTS uq_waiting_one_active_per_job ON waiting_sessions(job_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_waiting_client_event ON waiting_sessions(client_event_id) WHERE client_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_waiting_sessions_job ON waiting_sessions(job_id, started_at);

-- =====================================================================================================
-- 7. Customer ratings (distinct from completion_reviews, which is an internal operational check)
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS customer_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  customer_user_id UUID NOT NULL REFERENCES profiles(id),
  chauffeur_id UUID NULL REFERENCES chauffeurs(id), -- the chauffeur who actually completed the ride, fixed at submission
  provider_id UUID NULL REFERENCES providers(id),
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  punctuality_rating SMALLINT NULL CHECK (punctuality_rating BETWEEN 1 AND 5),
  professionalism_rating SMALLINT NULL CHECK (professionalism_rating BETWEEN 1 AND 5),
  vehicle_condition_rating SMALLINT NULL CHECK (vehicle_condition_rating BETWEEN 1 AND 5),
  comfort_rating SMALLINT NULL CHECK (comfort_rating BETWEEN 1 AND 5),
  comment TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'reported')),
  edit_window_ends_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (job_id, customer_user_id)
);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_chauffeur ON customer_reviews(chauffeur_id, status);

-- Moderation never rewrites a customer's words; it records visibility decisions.
CREATE TABLE IF NOT EXISTS review_moderation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES customer_reviews(id) ON DELETE CASCADE,
  action VARCHAR(20) NOT NULL CHECK (action IN ('reported', 'hidden', 'restored', 'dismissed')),
  actor_id UUID NULL REFERENCES profiles(id),
  reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =====================================================================================================
-- 8. Collections, settlements and the append-only financial journal
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS collection_declarations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id),
  booking_id UUID NOT NULL REFERENCES bookings(id),
  provider_id UUID NULL REFERENCES providers(id),
  chauffeur_id UUID NULL REFERENCES chauffeurs(id),
  amount_pence INTEGER NOT NULL CHECK (amount_pence > 0),
  method VARCHAR(20) NOT NULL CHECK (method IN ('cash', 'card_terminal', 'bank_transfer', 'other')),
  collected_on DATE NOT NULL,
  evidence_key VARCHAR(255) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'declared' CHECK (status IN ('declared', 'verified', 'rejected', 'disputed')),
  verified_by UUID NULL REFERENCES profiles(id),
  verified_at TIMESTAMPTZ NULL,
  review_notes TEXT NULL,
  client_event_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_collection_client_event ON collection_declarations(client_event_id) WHERE client_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_collection_declarations_job ON collection_declarations(job_id, status);

CREATE TABLE IF NOT EXISTS supplier_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id),
  reference VARCHAR(60) UNIQUE NOT NULL,
  direction VARCHAR(30) NOT NULL CHECK (direction IN ('company_pays_supplier', 'supplier_pays_company', 'offset')),
  amount_pence INTEGER NOT NULL CHECK (amount_pence > 0),
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  method VARCHAR(30) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
  external_reference VARCHAR(120) NULL,
  notes TEXT NULL,
  idempotency_key VARCHAR(120) UNIQUE NULL,
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS settlement_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id UUID NOT NULL REFERENCES supplier_settlements(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id),
  booking_id UUID NULL REFERENCES bookings(id),
  amount_pence INTEGER NOT NULL CHECK (amount_pence > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_settlement_allocations_settlement ON settlement_allocations(settlement_id);

-- Journal: one entry has two or more postings that balance (debits = credits). Rows are never updated or deleted;
-- a correction is a new entry that reverses the old one. Balances are always calculated from postings.
CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_type VARCHAR(40) NOT NULL,
  description TEXT NOT NULL,
  booking_id UUID NULL REFERENCES bookings(id),
  job_id UUID NULL REFERENCES booking_jobs(id),
  provider_id UUID NULL REFERENCES providers(id),
  source_type VARCHAR(40) NULL,
  source_id UUID NULL,
  idempotency_key VARCHAR(160) UNIQUE NULL,
  reverses_entry_id UUID NULL REFERENCES journal_entries(id),
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_one_reversal ON journal_entries(reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_journal_entries_provider ON journal_entries(provider_id, created_at);
CREATE INDEX IF NOT EXISTS idx_journal_entries_booking ON journal_entries(booking_id);

CREATE TABLE IF NOT EXISTS journal_postings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES journal_entries(id),
  account VARCHAR(60) NOT NULL,
  party_type VARCHAR(20) NOT NULL CHECK (party_type IN ('customer', 'supplier', 'company')),
  party_id UUID NULL,
  direction VARCHAR(6) NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_pence BIGINT NOT NULL CHECK (amount_pence > 0),
  currency CHAR(3) NOT NULL DEFAULT 'GBP',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_journal_postings_entry ON journal_postings(entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_postings_party ON journal_postings(party_type, party_id, account);

CREATE OR REPLACE FUNCTION journal_block_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'The financial journal is append-only: % on % is not allowed. Post a reversing entry instead.', TG_OP, TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entries_immutable ON journal_entries;
CREATE TRIGGER trg_journal_entries_immutable BEFORE UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION journal_block_changes();
DROP TRIGGER IF EXISTS trg_journal_postings_immutable ON journal_postings;
CREATE TRIGGER trg_journal_postings_immutable BEFORE UPDATE OR DELETE ON journal_postings FOR EACH ROW EXECUTE FUNCTION journal_block_changes();

-- Checked when the transaction commits, so an entry may be written posting by posting but can never be left unbalanced.
CREATE OR REPLACE FUNCTION journal_check_balanced() RETURNS trigger AS $$
DECLARE d BIGINT; c BIGINT; n INT;
BEGIN
  SELECT COALESCE(SUM(amount_pence) FILTER (WHERE direction = 'debit'), 0),
         COALESCE(SUM(amount_pence) FILTER (WHERE direction = 'credit'), 0),
         COUNT(*)
    INTO d, c, n FROM journal_postings WHERE entry_id = NEW.entry_id;
  IF n < 2 OR d <> c THEN
    RAISE EXCEPTION 'Journal entry % is not balanced (debits %, credits %, postings %).', NEW.entry_id, d, c, n;
  END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_balanced ON journal_postings;
CREATE CONSTRAINT TRIGGER trg_journal_balanced AFTER INSERT ON journal_postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_check_balanced();

-- =====================================================================================================
-- 9. Feature flags (all later phases start switched off) and row-level security
-- =====================================================================================================
CREATE TABLE IF NOT EXISTS feature_flags (
  key VARCHAR(80) PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT false,
  description TEXT NOT NULL,
  updated_by UUID NULL REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO feature_flags (key, description) VALUES
  ('dispatch.direct_assignment_v2', 'Eligible-chauffeur search, acknowledgement deadline and audited conflict override'),
  ('dispatch.external_marketplace', 'Dispatch groups, preferred suppliers and external opportunities'),
  ('dispatch.supplier_quotations', 'Supplier quotations, comparison and award'),
  ('ride.waiting_sessions', 'Multiple waiting sessions and waiting charges'),
  ('reviews.customer_ratings', 'Customer ratings and comments after completed rides'),
  ('finance.supplier_ledger', 'Append-only supplier ledger, collection declarations and settlements'),
  ('finance.payment_links', 'Hosted payment links and supplier remittances'),
  ('finance.refund_workflow', 'Provider-aware refunds with approvals'),
  ('mobile.manager_workspace', 'Full manager workspace in the mobile app')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE ride_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispatch_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispatch_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE preferred_chauffeurs ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_quotation_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE waiting_charge_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE waiting_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_moderation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_declarations ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE settlement_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE feature_flags ENABLE ROW LEVEL SECURITY;
