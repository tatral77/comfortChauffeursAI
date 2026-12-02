-- Admin-managed pricing. Rates belong to each vehicle. A change is a new row with a new effective date, so history is kept
-- and the latest row that has started is the one in use. All money is in pence and includes VAT.

CREATE TABLE IF NOT EXISTS vehicle_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  booking_fee_pence INTEGER NOT NULL CHECK (booking_fee_pence >= 0),
  -- Pence per mile for: first 17, next 12, next 6, next 5 and over 40 miles.
  band1_pence INTEGER NOT NULL CHECK (band1_pence >= 0),
  band2_pence INTEGER NOT NULL CHECK (band2_pence >= 0),
  band3_pence INTEGER NOT NULL CHECK (band3_pence >= 0),
  band4_pence INTEGER NOT NULL CHECK (band4_pence >= 0),
  band5_pence INTEGER NOT NULL CHECK (band5_pence >= 0),
  hourly_rate_pence INTEGER NOT NULL CHECK (hourly_rate_pence >= 0),
  minimum_hours NUMERIC(4,1) NOT NULL DEFAULT 2 CHECK (minimum_hours > 0),
  created_by_user_id UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vehicle_rates_vehicle ON vehicle_rates (vehicle_id, effective_from DESC);

-- Other charges: mandatory ones are added automatically to every booking they apply to; optional ones are added when chosen.
CREATE TABLE IF NOT EXISTS charge_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT NULL,
  -- fixed: one amount; per_unit: amount x quantity (seats, hours...); percent: a percentage of the journey fare.
  charge_type VARCHAR(12) NOT NULL CHECK (charge_type IN ('fixed', 'per_unit', 'percent')),
  amount_pence INTEGER NOT NULL DEFAULT 0 CHECK (amount_pence >= 0),
  percent NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (percent >= 0 AND percent <= 500),
  service_types TEXT[] NOT NULL DEFAULT '{}',
  mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  -- Optional time window (London time, may cross midnight) in which the charge applies, for example out-of-hours.
  window_start TIME NULL,
  window_end TIME NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE NULL,
  sort_order INTEGER NOT NULL DEFAULT 100,
  updated_by_user_id UUID NULL REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Starting rates from the November 2026 pricing guide, matched to each vehicle by name. Dummy values where no guide figure exists
-- (a vehicle outside the four guide groups uses the S-Class figures). Change them in Admin > Pricing.
INSERT INTO vehicle_rates (vehicle_id, effective_from, booking_fee_pence, band1_pence, band2_pence, band3_pence, band4_pence, band5_pence, hourly_rate_pence, minimum_hours)
SELECT v.id, CURRENT_DATE,
  CASE g WHEN 'e' THEN 15235 WHEN 'v' THEN 23650 WHEN 'r' THEN 29725 ELSE 20650 END,
  CASE g WHEN 'e' THEN 45 WHEN 'v' THEN 50 WHEN 'r' THEN 75 ELSE 50 END,
  CASE g WHEN 'e' THEN 325 WHEN 'v' THEN 417 WHEN 'r' THEN 708 ELSE 417 END,
  CASE g WHEN 'e' THEN 40 ELSE 50 END,
  CASE g WHEN 'e' THEN 40 WHEN 'v' THEN 350 WHEN 'r' THEN 350 ELSE 50 END,
  CASE g WHEN 'e' THEN 200 WHEN 'v' THEN 275 WHEN 'r' THEN 350 ELSE 250 END,
  CASE g WHEN 'e' THEN 9500 WHEN 'v' THEN 12750 WHEN 'r' THEN 15750 ELSE 12000 END,
  2
FROM (
  SELECT id, CASE
    WHEN lower(slug || ' ' || display_name) LIKE '%range%rover%' THEN 'r'
    WHEN lower(slug || ' ' || display_name) LIKE '%v-class%' THEN 'v'
    WHEN lower(slug || ' ' || display_name) LIKE '%e-class%' THEN 'e'
    ELSE 's' END AS g
  FROM vehicles
) v
WHERE NOT EXISTS (SELECT 1 FROM vehicle_rates r WHERE r.vehicle_id = v.id);

-- Dummy starting charges. The amounts are placeholders for the office to set.
INSERT INTO charge_rules (code, name, description, charge_type, amount_pence, service_types, mandatory, sort_order) VALUES
  ('airport_parking', 'Airport parking', 'Parking charged by the airport for the chauffeur''s wait. Added to every airport transfer.', 'fixed', 1000, ARRAY['airport-pickup','airport-dropoff'], TRUE, 10),
  ('meet_and_greet', 'Meet and greet', 'Chauffeur meets the passenger in the arrivals hall with a name board.', 'fixed', 2500, ARRAY['airport-pickup'], FALSE, 20),
  ('child_seat', 'Child seat', 'Per seat, up to two seats.', 'per_unit', 1000, ARRAY['point-to-point','airport-pickup','airport-dropoff','hourly-hire'], FALSE, 30)
ON CONFLICT (code) DO NOTHING;
INSERT INTO charge_rules (code, name, description, charge_type, percent, service_types, mandatory, window_start, window_end, active, sort_order) VALUES
  ('out_of_hours', 'Out-of-hours supplement', '15% of the journey fare for pickups between 10pm and 6am (London time). Switched off until the office turns it on.', 'percent', 15, ARRAY['point-to-point','airport-pickup','airport-dropoff','hourly-hire'], TRUE, '22:00', '06:00', FALSE, 40)
ON CONFLICT (code) DO NOTHING;
