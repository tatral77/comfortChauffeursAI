-- Live position of the chauffeur while a journey is under way, so the customer can follow the car.
-- Only written while the journey is active; erased by the retention job after privacy.locationRetentionDays (default 30).
CREATE TABLE IF NOT EXISTS job_location_pings (
  id BIGSERIAL PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  lat NUMERIC(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng NUMERIC(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m INTEGER NULL CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 100000),
  heading_deg INTEGER NULL CHECK (heading_deg IS NULL OR heading_deg BETWEEN 0 AND 360),
  speed_mps NUMERIC(6,2) NULL CHECK (speed_mps IS NULL OR speed_mps BETWEEN 0 AND 120),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_location_pings_job_time ON job_location_pings (job_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_location_pings_recorded ON job_location_pings (recorded_at);
