-- Comfort Chauffeurs: Phase 2 Schema Migration
-- Admin & Customer Portals, RBAC, Quotes, Claims, Changes, Cancellations, Audit, CMS

-- 1. PROFILES TABLE
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NULL,
  password_hash VARCHAR(255) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON profiles(status);

-- 2. ROLE MEMBERSHIPS TABLE
CREATE TABLE IF NOT EXISTS role_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_role_memberships_user_id ON role_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_role_memberships_role ON role_memberships(role);

-- 3. BOOKING CLAIM TOKENS
CREATE TABLE IF NOT EXISTS booking_claim_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  token_hash VARCHAR(64) NOT NULL,
  recipient_email VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_claim_tokens_hash ON booking_claim_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_claim_tokens_booking ON booking_claim_tokens(booking_id);

-- 4. QUOTE VERSIONS TABLE
CREATE TABLE IF NOT EXISTS quote_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'draft',
  currency VARCHAR(3) NOT NULL DEFAULT 'GBP',
  subtotal_pence INTEGER NOT NULL,
  vat_pence INTEGER NOT NULL DEFAULT 0,
  extras_pence INTEGER NOT NULL DEFAULT 0,
  discount_pence INTEGER NOT NULL DEFAULT 0,
  total_pence INTEGER NOT NULL,
  inclusions TEXT[] NOT NULL DEFAULT '{}',
  exclusions TEXT[] NOT NULL DEFAULT '{}',
  terms_and_conditions TEXT NULL,
  itinerary_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TIMESTAMPTZ NULL,
  issued_at TIMESTAMPTZ NULL,
  created_by_user_id UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(booking_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_quote_versions_booking ON quote_versions(booking_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_quote_versions_status ON quote_versions(status);

-- 5. QUOTE LINES TABLE
CREATE TABLE IF NOT EXISTS quote_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_version_id UUID NOT NULL REFERENCES quote_versions(id) ON DELETE CASCADE,
  line_type VARCHAR(50) NOT NULL,
  description VARCHAR(255) NOT NULL,
  unit_price_pence INTEGER NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  total_price_pence INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quote_lines_version ON quote_lines(quote_version_id);

-- 6. QUOTE ACCEPTANCES
CREATE TABLE IF NOT EXISTS quote_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_version_id UUID NOT NULL REFERENCES quote_versions(id) ON DELETE CASCADE,
  accepted_by_user_id UUID NOT NULL REFERENCES profiles(id),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address VARCHAR(50) NULL,
  user_agent TEXT NULL
);

-- 7. CHANGE REQUESTS TABLE
CREATE TABLE IF NOT EXISTS change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL REFERENCES profiles(id),
  request_type VARCHAR(50) NOT NULL,
  details TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  staff_notes TEXT NULL,
  reviewed_by_user_id UUID NULL REFERENCES profiles(id),
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_change_requests_booking ON change_requests(booking_id);

-- 8. CANCELLATION REQUESTS TABLE
CREATE TABLE IF NOT EXISTS cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL REFERENCES profiles(id),
  reason TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  cancellation_fee_pence INTEGER NOT NULL DEFAULT 0,
  staff_notes TEXT NULL,
  reviewed_by_user_id UUID NULL REFERENCES profiles(id),
  reviewed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cancellation_requests_booking ON cancellation_requests(booking_id);

-- 9. BOOKING MESSAGES TABLE
CREATE TABLE IF NOT EXISTS booking_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  sender_user_id UUID NULL REFERENCES profiles(id),
  sender_name VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  visibility VARCHAR(50) NOT NULL DEFAULT 'customer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_messages_booking ON booking_messages(booking_id, created_at ASC);

-- 10. AUDIT EVENTS TABLE
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NULL REFERENCES profiles(id),
  actor_role VARCHAR(50) NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  action VARCHAR(50) NOT NULL,
  previous_state JSONB NULL,
  new_state JSONB NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(50) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_entity ON audit_events(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_created ON audit_events(created_at DESC);

-- 11. CMS PAGES TABLE
CREATE TABLE IF NOT EXISTS cms_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(100) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'published',
  published_at TIMESTAMPTZ NULL,
  updated_by_user_id UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. BUSINESS SETTINGS TABLE
CREATE TABLE IF NOT EXISTS business_settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by_user_id UUID NULL REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. EXTEND BOOKINGS TABLE
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS internal_notes TEXT NULL;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS assigned_quote_version_id UUID NULL;

-- RLS POLICIES FOR PHASE 2 TABLES
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_claim_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE cancellation_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE cms_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_settings ENABLE ROW LEVEL SECURITY;

-- Deny all anonymous access to internal tables by default
DROP POLICY IF EXISTS "Deny anon access to profiles" ON profiles;
CREATE POLICY "Deny anon access to profiles" ON profiles FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to role_memberships" ON role_memberships;
CREATE POLICY "Deny anon access to role_memberships" ON role_memberships FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to quote_versions" ON quote_versions;
CREATE POLICY "Deny anon access to quote_versions" ON quote_versions FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny anon access to audit_events" ON audit_events;
CREATE POLICY "Deny anon access to audit_events" ON audit_events FOR ALL TO anon USING (false);

-- Public can read published CMS pages
DROP POLICY IF EXISTS "Public can view published CMS" ON cms_pages;
CREATE POLICY "Public can view published CMS" ON cms_pages FOR SELECT TO anon, authenticated USING (status = 'published');
