-- Dispatch Phase 6: customer ratings and ride comments. Additive.
-- customer_reviews and review_moderation_events came with Phase 1. This adds edit history, withdrawal, report details
-- and a database rule that stops anyone but the customer's own edit from changing a rating or comment.

ALTER TABLE customer_reviews
  ADD COLUMN IF NOT EXISTS edit_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS withdrawn_by_customer BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reported_by_role VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS reported_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_comment_len') THEN
    ALTER TABLE customer_reviews ADD CONSTRAINT customer_reviews_comment_len CHECK (comment IS NULL OR char_length(comment) <= 2000);
  END IF;
END $$;

-- Every version a customer has written is kept; moderation never edits these.
CREATE TABLE IF NOT EXISTS customer_review_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES customer_reviews(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  rating SMALLINT NOT NULL,
  punctuality_rating SMALLINT NULL,
  professionalism_rating SMALLINT NULL,
  vehicle_condition_rating SMALLINT NULL,
  comfort_rating SMALLINT NULL,
  comment TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (review_id, revision)
);
ALTER TABLE customer_review_revisions ENABLE ROW LEVEL SECURITY;

-- The customer's words and stars can change only inside the customer's own edit (which sets app.review_customer_edit).
-- Administrators can hide, restore or dismiss a report, but cannot rewrite a rating or comment, even with direct SQL.
CREATE OR REPLACE FUNCTION protect_customer_review() RETURNS trigger AS $$
BEGIN
  IF (NEW.rating, NEW.punctuality_rating, NEW.professionalism_rating, NEW.vehicle_condition_rating, NEW.comfort_rating, NEW.comment, NEW.chauffeur_id, NEW.provider_id, NEW.job_id, NEW.customer_user_id)
     IS DISTINCT FROM
     (OLD.rating, OLD.punctuality_rating, OLD.professionalism_rating, OLD.vehicle_condition_rating, OLD.comfort_rating, OLD.comment, OLD.chauffeur_id, OLD.provider_id, OLD.job_id, OLD.customer_user_id)
     AND COALESCE(current_setting('app.review_customer_edit', true), '') <> 'on' THEN
    RAISE EXCEPTION 'A customer review can only be changed by the customer who wrote it';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_protect_customer_review ON customer_reviews;
CREATE TRIGGER trg_protect_customer_review BEFORE UPDATE ON customer_reviews
  FOR EACH ROW EXECUTE FUNCTION protect_customer_review();

-- Moderation history is append-only.
CREATE OR REPLACE FUNCTION review_moderation_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Moderation history cannot be changed or deleted'; END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_review_moderation_append_only ON review_moderation_events;
CREATE TRIGGER trg_review_moderation_append_only BEFORE UPDATE OR DELETE ON review_moderation_events
  FOR EACH ROW EXECUTE FUNCTION review_moderation_append_only();
ALTER TABLE review_moderation_events DROP CONSTRAINT IF EXISTS review_moderation_events_action_check;
ALTER TABLE review_moderation_events ADD CONSTRAINT review_moderation_events_action_check
  CHECK (action IN ('reported', 'hidden', 'restored', 'dismissed', 'withdrawn'));

CREATE INDEX IF NOT EXISTS idx_customer_reviews_provider ON customer_reviews(provider_id, status);

INSERT INTO business_settings (key, value) VALUES
  ('reviews', '{"submissionWindowDays": 14, "editWindowHours": 24, "lowRatingThreshold": 2}'::jsonb)
ON CONFLICT (key) DO NOTHING;
