-- Per-vehicle rates (per mile, per hour, waiting), VAT shown separately, return journeys, a trip log kept by the chauffeur
-- (start and end mileage, times, waiting) and charges added after the trip (extra time, extra miles, waiting, parking, tolls).
-- Rates are now stored WITHOUT VAT. VAT is added on top and shown on its own line.

-- ---------------------------------------------------------------------------------------------------
-- Vehicle rates: the booking fee and the five distance bands are no longer used.
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE vehicle_rates
  ALTER COLUMN booking_fee_pence SET DEFAULT 0,
  ALTER COLUMN band1_pence SET DEFAULT 0,
  ALTER COLUMN band2_pence SET DEFAULT 0,
  ALTER COLUMN band3_pence SET DEFAULT 0,
  ALTER COLUMN band4_pence SET DEFAULT 0,
  ALTER COLUMN band5_pence SET DEFAULT 0,
  ALTER COLUMN minimum_hours SET DEFAULT 3;
ALTER TABLE vehicle_rates
  ADD COLUMN IF NOT EXISTS per_mile_pence INTEGER NOT NULL DEFAULT 0 CHECK (per_mile_pence >= 0),
  ADD COLUMN IF NOT EXISTS empty_return_percent NUMERIC(5,2) NOT NULL DEFAULT 50 CHECK (empty_return_percent >= 0 AND empty_return_percent <= 100),
  ADD COLUMN IF NOT EXISTS waiting_rate_per_hour_pence INTEGER NOT NULL DEFAULT 0 CHECK (waiting_rate_per_hour_pence >= 0),
  ADD COLUMN IF NOT EXISTS waiting_free_minutes INTEGER NOT NULL DEFAULT 45 CHECK (waiting_free_minutes >= 0),
  ADD COLUMN IF NOT EXISTS waiting_increment_minutes INTEGER NOT NULL DEFAULT 15 CHECK (waiting_increment_minutes > 0),
  ADD COLUMN IF NOT EXISTS included_miles_per_hour INTEGER NOT NULL DEFAULT 10 CHECK (included_miles_per_hour >= 0);

-- A new rate row, today, for every vehicle still on the old structure. The S-Class takes the figures in the booking fare guide
-- (£3.50 a mile, £75 an hour, £50 an hour waiting). The other vehicles are scaled from it in proportion to their old rates and
-- rounded to the nearest 50p. The office can change every figure in Admin > Pricing.
WITH cur AS (
  SELECT DISTINCT ON (vehicle_id) * FROM vehicle_rates
   WHERE effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
   ORDER BY vehicle_id, effective_from DESC, created_at DESC
), calc AS (
  SELECT c.vehicle_id,
         (ROUND((350 * CASE WHEN c.band1_pence > 0 THEN c.band1_pence ELSE 160 END / 160.0) / 50) * 50)::int AS pm,
         (ROUND((7500 * CASE WHEN c.hourly_rate_pence > 0 THEN c.hourly_rate_pence ELSE 12000 END / 12000.0) / 50) * 50)::int AS hr
    FROM cur c WHERE c.per_mile_pence = 0
)
INSERT INTO vehicle_rates (vehicle_id, effective_from, per_mile_pence, hourly_rate_pence, waiting_rate_per_hour_pence, minimum_hours)
SELECT vehicle_id, (NOW() AT TIME ZONE 'Europe/London')::date, pm, hr, (ROUND(hr * 2 / 3.0 / 500) * 500)::int, 3 FROM calc;

-- ---------------------------------------------------------------------------------------------------
-- Optional extras are now before VAT. Airport parking is charged after the trip instead of at booking; the out-of-hours
-- supplement stays off. Amounts the office already changed are left alone.
-- ---------------------------------------------------------------------------------------------------
UPDATE charge_rules SET mandatory = FALSE, active = FALSE, updated_at = NOW() WHERE code = 'airport_parking';
UPDATE charge_rules SET amount_pence = 800, updated_at = NOW() WHERE code = 'child_seat' AND amount_pence = 1000;
UPDATE charge_rules SET amount_pence = 2000, updated_at = NOW() WHERE code = 'meet_and_greet' AND amount_pence = 2500;

-- VAT: one company rate, and which kinds of charge carry it. Parking and tolls are costs passed on, so no VAT by default;
-- the company's accountant should confirm. Changed in Admin > Pricing.
INSERT INTO business_settings (key, value) VALUES
  ('vat', '{"ratePercent": 20, "taxable": {"fare": true, "extras": true, "extra_time": true, "extra_miles": true, "waiting": true, "parking": false, "toll": false, "other": true}}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------------------------------
-- The fare agreed at booking, with its workings, and the return leg
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS fare_net_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS fare_vat_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS fare_total_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS fare_details JSONB NULL;

ALTER TABLE booking_jobs
  ADD COLUMN IF NOT EXISTS return_journey BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS return_address TEXT NULL,
  ADD COLUMN IF NOT EXISTS return_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS quoted_miles NUMERIC(8,1) NULL;

-- ---------------------------------------------------------------------------------------------------
-- Trip log: what the chauffeur records for each job
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_trip_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES booking_jobs(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  start_mileage NUMERIC(9,1) NULL CHECK (start_mileage >= 0),
  end_mileage NUMERIC(9,1) NULL CHECK (end_mileage >= 0),
  started_at TIMESTAMPTZ NULL,
  ended_at TIMESTAMPTZ NULL,
  waiting_minutes INTEGER NOT NULL DEFAULT 0 CHECK (waiting_minutes >= 0),
  waiting_started_at TIMESTAMPTZ NULL,
  parking_pence INTEGER NOT NULL DEFAULT 0 CHECK (parking_pence >= 0),
  toll_pence INTEGER NOT NULL DEFAULT 0 CHECK (toll_pence >= 0),
  notes TEXT NULL,
  variance_flag TEXT NULL,
  recorded_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_mileage IS NULL OR start_mileage IS NULL OR end_mileage >= start_mileage)
);
CREATE INDEX IF NOT EXISTS idx_job_trip_logs_booking ON job_trip_logs(booking_id);
ALTER TABLE job_trip_logs ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------------
-- Charges added after the trip
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS booking_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE SET NULL,
  charge_type VARCHAR(20) NOT NULL CHECK (charge_type IN ('extra_time', 'extra_miles', 'waiting', 'parking', 'toll', 'other')),
  description VARCHAR(240) NOT NULL,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  net_pence INTEGER NOT NULL CHECK (net_pence >= 0),
  vat_pence INTEGER NOT NULL DEFAULT 0 CHECK (vat_pence >= 0),
  total_pence INTEGER NOT NULL CHECK (total_pence >= 0),
  status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'waived')),
  source VARCHAR(12) NOT NULL DEFAULT 'system' CHECK (source IN ('system', 'chauffeur', 'admin')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  waived_reason TEXT NULL,
  created_by UUID NULL REFERENCES profiles(id),
  approved_by UUID NULL REFERENCES profiles(id),
  approved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_booking_charges_booking ON booking_charges(booking_id, status);
ALTER TABLE booking_charges ENABLE ROW LEVEL SECURITY;
