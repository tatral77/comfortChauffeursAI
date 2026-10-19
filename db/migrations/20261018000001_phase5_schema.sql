-- Comfort Chauffeurs: Phase 5 Schema Migration
-- Comprehensive Multi-Vehicle Bookings, Events, Tours, Continuity Groups, Journey Legs & Partial Cancellations

-- 1. EXTEND BOOKINGS TABLE
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'bookings' AND column_name = 'booking_type'
  ) THEN
    ALTER TABLE bookings ADD COLUMN booking_type VARCHAR(50) NOT NULL DEFAULT 'single';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'bookings' AND column_name = 'itinerary_version'
  ) THEN
    ALTER TABLE bookings ADD COLUMN itinerary_version INTEGER NOT NULL DEFAULT 1;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'bookings' AND column_name = 'event_status'
  ) THEN
    ALTER TABLE bookings ADD COLUMN event_status VARCHAR(50) NOT NULL DEFAULT 'standard';
  END IF;
END $$;

-- 2. EVENT DETAILS TABLE
CREATE TABLE IF NOT EXISTS event_details (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  event_name VARCHAR(255) NOT NULL,
  event_type VARCHAR(100) NOT NULL DEFAULT 'corporate_event', -- corporate_event, wedding, private_tour, vip_delegation, diplomatic, sports_arts
  organiser_name VARCHAR(255) NOT NULL,
  organiser_email VARCHAR(255) NOT NULL,
  organiser_phone VARCHAR(50) NOT NULL,
  billing_party VARCHAR(255) NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  planning_passenger_total INTEGER NOT NULL DEFAULT 1,
  special_instructions TEXT NULL,
  onsite_coordinator_name VARCHAR(255) NULL,
  onsite_coordinator_phone VARCHAR(50) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(booking_id)
);

CREATE INDEX IF NOT EXISTS idx_event_details_booking ON event_details(booking_id);

-- 3. CONTINUITY GROUPS TABLE
-- Models requirements where the same vehicle and/or chauffeur must remain dedicated across multiple jobs/intervals
CREATE TABLE IF NOT EXISTS continuity_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  group_name VARCHAR(100) NOT NULL,
  required_continuity_type VARCHAR(50) NOT NULL DEFAULT 'vehicle_and_chauffeur', -- vehicle_and_chauffeur, vehicle_only, chauffeur_only
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_continuity_groups_booking ON continuity_groups(booking_id);

-- 4. EXTEND BOOKING_JOBS TABLE FOR PHASE 5
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'job_type'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN job_type VARCHAR(50) NOT NULL DEFAULT 'transfer'; -- transfer, standby, disposal, tour_day
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'continuity_group_id'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN continuity_group_id UUID NULL REFERENCES continuity_groups(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'job_sequence'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN job_sequence INTEGER NOT NULL DEFAULT 1;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'day_number'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN day_number INTEGER NOT NULL DEFAULT 1;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'is_cancelled'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN is_cancelled BOOLEAN NOT NULL DEFAULT false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'cancellation_reason'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN cancellation_reason TEXT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'lead_passenger_name'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN lead_passenger_name VARCHAR(255) NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'lead_passenger_phone'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN lead_passenger_phone VARCHAR(50) NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'special_equipment'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN special_equipment JSONB NOT NULL DEFAULT '[]'::jsonb;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'standby_duration_hours'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN standby_duration_hours NUMERIC(5,2) NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_booking_jobs_continuity ON booking_jobs(continuity_group_id);
CREATE INDEX IF NOT EXISTS idx_booking_jobs_sequence ON booking_jobs(booking_id, day_number, job_sequence);

-- 5. JOURNEY LEGS TABLE (Ordered legs within a complex job)
CREATE TABLE IF NOT EXISTS journey_legs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  leg_sequence INTEGER NOT NULL DEFAULT 1,
  leg_title VARCHAR(255) NOT NULL, -- e.g. "Airport to Hotel", "Hotel to Ceremony", "Standby at Venue"
  leg_type VARCHAR(50) NOT NULL DEFAULT 'transit', -- transit, standby, scheduled_stop
  pickup_address VARCHAR(500) NOT NULL,
  pickup_at TIMESTAMPTZ NOT NULL,
  dropoff_address VARCHAR(500) NOT NULL,
  dropoff_at TIMESTAMPTZ NOT NULL,
  passenger_count INTEGER NOT NULL DEFAULT 1,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_id, leg_sequence)
);

CREATE INDEX IF NOT EXISTS idx_journey_legs_job ON journey_legs(job_id, leg_sequence);

-- 6. ORDERED STOPS TABLE (Intermediate waypoints within a journey leg)
CREATE TABLE IF NOT EXISTS ordered_stops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  leg_id UUID NOT NULL REFERENCES journey_legs(id) ON DELETE CASCADE,
  stop_sequence INTEGER NOT NULL DEFAULT 1,
  stop_address VARCHAR(500) NOT NULL,
  expected_arrival TIMESTAMPTZ NULL,
  expected_departure TIMESTAMPTZ NULL,
  waiting_time_minutes INTEGER NOT NULL DEFAULT 0,
  stop_purpose VARCHAR(100) NULL, -- guest_pickup, guest_dropoff, photo_shoot, rest_stop
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(leg_id, stop_sequence)
);

CREATE INDEX IF NOT EXISTS idx_ordered_stops_leg ON ordered_stops(leg_id, stop_sequence);

-- 7. PASSENGER GROUPS & LEG LOADS TABLE
-- Tracks dynamic passenger loads on specific movements to ensure instantaneous vehicle capacity is not exceeded
CREATE TABLE IF NOT EXISTS leg_loads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  leg_id UUID NOT NULL REFERENCES journey_legs(id) ON DELETE CASCADE,
  group_identifier VARCHAR(100) NOT NULL, -- e.g. "Bridal Party", "Keynote Speakers", "VIP Board of Directors"
  passenger_count INTEGER NOT NULL DEFAULT 1,
  luggage_count INTEGER NOT NULL DEFAULT 0,
  contact_name VARCHAR(255) NULL,
  contact_phone VARCHAR(50) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leg_loads_leg ON leg_loads(leg_id);

-- 8. ITINERARY REVISIONS & ITEMS (Optimistic Concurrency & Versioned Quotes)
CREATE TABLE IF NOT EXISTS itinerary_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'draft', -- draft, issued, accepted, superseded, rejected
  created_by UUID NULL REFERENCES profiles(id),
  total_net_pence BIGINT NOT NULL DEFAULT 0,
  discount_pence BIGINT NOT NULL DEFAULT 0,
  tax_pence BIGINT NOT NULL DEFAULT 0,
  total_gross_pence BIGINT NOT NULL DEFAULT 0,
  terms_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  issued_at TIMESTAMPTZ NULL,
  accepted_at TIMESTAMPTZ NULL,
  accepted_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(booking_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_itinerary_revisions_booking ON itinerary_revisions(booking_id, revision_number DESC);

CREATE TABLE IF NOT EXISTS itinerary_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id UUID NOT NULL REFERENCES itinerary_revisions(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  item_type VARCHAR(50) NOT NULL DEFAULT 'vehicle_service', -- vehicle_service, standby_charge, event_management_fee, overnight_subsistence, optional_addon
  description VARCHAR(500) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_pence BIGINT NOT NULL DEFAULT 0,
  total_price_pence BIGINT NOT NULL DEFAULT 0,
  allocated_discount_pence BIGINT NOT NULL DEFAULT 0,
  final_price_pence BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_itinerary_items_revision ON itinerary_items(revision_id);

-- 9. VARIATION REQUESTS TABLE (Itinerary Change Diffs)
CREATE TABLE IF NOT EXISTS variation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES profiles(id),
  base_revision_id UUID NOT NULL REFERENCES itinerary_revisions(id),
  status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, approved, rejected, withdrawn
  diff_summary JSONB NOT NULL, -- { added_jobs, removed_jobs, timing_changes, capacity_changes, price_impact_pence }
  customer_reason TEXT NOT NULL,
  admin_review_notes TEXT NULL,
  reviewed_by UUID NULL REFERENCES profiles(id),
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variation_requests_booking ON variation_requests(booking_id, created_at DESC);

-- 10. PARTIAL CANCELLATIONS & CHARGE ALLOCATIONS TABLE
CREATE TABLE IF NOT EXISTS partial_cancellations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  cancelled_job_ids JSONB NOT NULL, -- Array of job UUIDs
  reason TEXT NOT NULL,
  cancelled_by UUID NOT NULL REFERENCES profiles(id),
  original_total_pence BIGINT NOT NULL,
  cancellation_fee_pence BIGINT NOT NULL DEFAULT 0,
  refund_credit_pence BIGINT NOT NULL DEFAULT 0,
  revised_total_pence BIGINT NOT NULL,
  supplier_impact_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_partial_cancellations_booking ON partial_cancellations(booking_id);

CREATE TABLE IF NOT EXISTS charge_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  partial_cancellation_id UUID NULL REFERENCES partial_cancellations(id) ON DELETE SET NULL,
  allocation_type VARCHAR(50) NOT NULL, -- original_charge, cancellation_fee, customer_credit, supplier_deduction
  amount_pence BIGINT NOT NULL,
  description VARCHAR(500) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_charge_allocations_booking ON charge_allocations(booking_id);
CREATE INDEX IF NOT EXISTS idx_charge_allocations_job ON charge_allocations(job_id);

-- 11. DRAFTS TABLE (Server-Side Recoverable Event Drafts)
CREATE TABLE IF NOT EXISTS comprehensive_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES profiles(id) ON DELETE CASCADE,
  guest_recovery_token_hash VARCHAR(64) NULL,
  token_expires_at TIMESTAMPTZ NULL,
  draft_payload JSONB NOT NULL,
  step_completed INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comprehensive_drafts_user ON comprehensive_drafts(user_id);
CREATE INDEX IF NOT EXISTS idx_comprehensive_drafts_token ON comprehensive_drafts(guest_recovery_token_hash);
