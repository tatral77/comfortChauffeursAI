-- Comfort Chauffeurs: Phase 1 Schema Migration
-- Authoritative PostgreSQL / Supabase Schema

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. VEHICLES TABLE
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(100) UNIQUE NOT NULL,
  display_name VARCHAR(255) NOT NULL,
  category VARCHAR(100) NOT NULL,
  short_description TEXT NOT NULL,
  full_description TEXT NOT NULL,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  public_image_path VARCHAR(255) NOT NULL,
  published_hourly_rate_pence INTEGER NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'GBP',
  published_min_hours INTEGER NOT NULL DEFAULT 6,
  published_seat_label VARCHAR(50) NOT NULL,
  published_bag_label VARCHAR(50) NOT NULL,
  verified_passenger_capacity INTEGER NULL,
  verified_luggage_rules TEXT NULL,
  operational_review_required BOOLEAN NOT NULL DEFAULT true,
  active BOOLEAN NOT NULL DEFAULT true,
  price_schedule JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_active_slug ON vehicles(active, slug);

-- 2. BOOKINGS TABLE
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_reference VARCHAR(50) UNIQUE NOT NULL,
  booking_type VARCHAR(50) NOT NULL DEFAULT 'single',
  customer_user_id UUID NULL,
  booker_name VARCHAR(255) NOT NULL,
  booker_email VARCHAR(255) NOT NULL,
  booker_phone VARCHAR(50) NOT NULL,
  is_passenger_booker BOOLEAN NOT NULL DEFAULT true,
  passenger_name VARCHAR(255) NULL,
  passenger_phone VARCHAR(50) NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'requested',
  terms_version VARCHAR(50) NOT NULL DEFAULT '2026-v1',
  privacy_version VARCHAR(50) NOT NULL DEFAULT '2026-v1',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_reference ON bookings(public_reference);
CREATE INDEX IF NOT EXISTS idx_bookings_status_created ON bookings(status, created_at DESC);

-- 3. BOOKING JOBS TABLE (Enforce child job per Phase 1 request)
CREATE TABLE IF NOT EXISTS booking_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  service_type VARCHAR(50) NOT NULL,
  pickup_address TEXT NOT NULL,
  dropoff_address TEXT NOT NULL,
  local_timezone VARCHAR(50) NOT NULL DEFAULT 'Europe/London',
  pickup_at TIMESTAMPTZ NOT NULL,
  requested_dropoff_at TIMESTAMPTZ NOT NULL,
  passengers INTEGER NOT NULL,
  large_suitcases INTEGER NOT NULL DEFAULT 0,
  cabin_bags INTEGER NOT NULL DEFAULT 0,
  special_baggage TEXT NULL,
  hourly_hours INTEGER NULL,
  notes TEXT NULL,
  airport_details JSONB NULL,
  review_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_jobs_booking_id ON booking_jobs(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_jobs_vehicle_id ON booking_jobs(vehicle_id);

-- 4. CONTACT ENQUIRIES TABLE
CREATE TABLE IF NOT EXISTS contact_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NULL,
  subject VARCHAR(255) NULL,
  message TEXT NOT NULL,
  privacy_version VARCHAR(50) NOT NULL DEFAULT '2026-v1',
  status VARCHAR(50) NOT NULL DEFAULT 'received',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_enquiries_reference ON contact_enquiries(reference);

-- 5. EMAIL OUTBOX TABLE (Transactional Outbox Pattern)
CREATE TABLE IF NOT EXISTS email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key VARCHAR(100) UNIQUE NOT NULL,
  associated_record_type VARCHAR(50) NOT NULL,
  associated_record_id UUID NOT NULL,
  template VARCHAR(50) NOT NULL,
  recipient VARCHAR(255) NOT NULL,
  reply_to VARCHAR(255) NULL,
  subject VARCHAR(255) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider_message_id VARCHAR(255) NULL,
  last_error TEXT NULL,
  sent_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_worker ON email_outbox(status, next_attempt_at) WHERE status IN ('pending', 'failed');

-- 6. SUBMISSION IDEMPOTENCY TABLE
CREATE TABLE IF NOT EXISTS submission_idempotency (
  key_hash VARCHAR(64) PRIMARY KEY,
  endpoint VARCHAR(100) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  related_reference VARCHAR(50) NOT NULL,
  response_payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submission_idempotency_expiry ON submission_idempotency(expires_at);

-- ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE submission_idempotency ENABLE ROW LEVEL SECURITY;

-- Anonymous public read access ONLY to active vehicles
DROP POLICY IF EXISTS "Public can view active vehicles" ON vehicles;
CREATE POLICY "Public can view active vehicles" ON vehicles
  FOR SELECT
  TO anon, authenticated
  USING (active = true);

-- Deny all public anon/authenticated read and write to bookings, jobs, enquiries, outbox
DROP POLICY IF EXISTS "Deny anon access to bookings" ON bookings;
CREATE POLICY "Deny anon access to bookings" ON bookings FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to booking_jobs" ON booking_jobs;
CREATE POLICY "Deny anon access to booking_jobs" ON booking_jobs FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to contact_enquiries" ON contact_enquiries;
CREATE POLICY "Deny anon access to contact_enquiries" ON contact_enquiries FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to email_outbox" ON email_outbox;
CREATE POLICY "Deny anon access to email_outbox" ON email_outbox FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to submission_idempotency" ON submission_idempotency;
CREATE POLICY "Deny anon access to submission_idempotency" ON submission_idempotency FOR ALL TO anon USING (false);
