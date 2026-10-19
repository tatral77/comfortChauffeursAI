-- Sprint 1 security hardening (additive, idempotent).
-- NestJS connects with a privileged role and enforces authorisation itself; the Supabase
-- REST API (anon / authenticated keys) must have NO direct access to application tables.

-- 1. AUTH: session revocation, lockout, email verification, refresh tokens, one-time tokens
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ NULL;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ NULL;
-- Existing accounts pre-date verification: grandfather them in.
UPDATE profiles SET email_verified_at = created_at WHERE email_verified_at IS NULL;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  replaced_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens(family_id);

CREATE TABLE IF NOT EXISTS auth_one_time_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  purpose VARCHAR(30) NOT NULL, -- 'email_verify' | 'password_reset'
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_ott_user ON auth_one_time_tokens(user_id, purpose);

-- 2. CLAIM CODES: brute-force protection
ALTER TABLE booking_claim_tokens ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

-- 3. OUTBOX: worker leases so several API/worker instances never send the same mail
ALTER TABLE email_outbox ADD COLUMN IF NOT EXISTS locked_by VARCHAR(100) NULL;
ALTER TABLE email_outbox ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ NULL;

-- 4. DOUBLE-BOOKING GUARD enforced by the database (committed reservations only;
--    short-lived holds are filtered by expires_at in application queries).
CREATE EXTENSION IF NOT EXISTS btree_gist;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'resource_reservations_no_overlap') THEN
    IF EXISTS (
      SELECT 1 FROM resource_reservations a JOIN resource_reservations b
        ON a.id < b.id AND a.resource_type = b.resource_type AND a.resource_id = b.resource_id
       AND a.status = 'committed' AND b.status = 'committed'
       AND tstzrange(a.start_time, a.end_time, '[)') && tstzrange(b.start_time, b.end_time, '[)')
    ) THEN
      RAISE EXCEPTION 'Existing overlapping committed reservations must be resolved before adding resource_reservations_no_overlap';
    END IF;
    ALTER TABLE resource_reservations ADD CONSTRAINT resource_reservations_no_overlap
      EXCLUDE USING gist (
        resource_type WITH =,
        resource_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
      ) WHERE (status = 'committed');
  END IF;
END $$;

-- 5. ROW LEVEL SECURITY EVERYWHERE + no default exposure to Supabase API roles
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM authenticated;
  END IF;
END $$;

-- Re-grant only the intentionally public, policy-protected reads.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    GRANT USAGE ON SCHEMA public TO anon;
    GRANT SELECT ON vehicles, cms_pages TO anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT USAGE ON SCHEMA public TO authenticated;
    GRANT SELECT ON vehicles, cms_pages TO authenticated;
  END IF;
END $$;

-- Authenticated clients also need the vehicles read policy (Phase 1 created it for anon only).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'vehicles' AND policyname = 'Authenticated can view active vehicles') THEN
    CREATE POLICY "Authenticated can view active vehicles" ON vehicles FOR SELECT TO authenticated USING (active = true);
  END IF;
END $$;
