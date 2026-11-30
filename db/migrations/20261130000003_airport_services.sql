-- Optional services for airport transfers (Windsor Suite at Heathrow, Meet and Greet on arrival and departure).
-- A service is priced per passenger and can be charged at booking or after the journey ("charged_when"). It can be limited to
-- certain airports. The customer's choices are kept on the job with the price at the time, so a later price change does not alter them.

ALTER TABLE charge_rules ALTER COLUMN charge_type TYPE VARCHAR(20);
ALTER TABLE charge_rules DROP CONSTRAINT IF EXISTS charge_rules_charge_type_check;
ALTER TABLE charge_rules ADD CONSTRAINT charge_rules_charge_type_check CHECK (charge_type IN ('fixed', 'per_unit', 'percent', 'per_passenger'));
ALTER TABLE charge_rules
  ADD COLUMN IF NOT EXISTS charged_when VARCHAR(12) NOT NULL DEFAULT 'booking' CHECK (charged_when IN ('booking', 'after_trip')),
  ADD COLUMN IF NOT EXISTS airport_codes TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS services JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE booking_charges DROP CONSTRAINT IF EXISTS booking_charges_charge_type_check;
ALTER TABLE booking_charges ADD CONSTRAINT booking_charges_charge_type_check CHECK (charge_type IN ('extra_time', 'extra_miles', 'waiting', 'parking', 'toll', 'service', 'other'));

-- Meet and greet: per passenger, charged after the journey, on arrival and departure. Only changed while it still has the starting
-- values, so an amount the office has set is kept.
UPDATE charge_rules
   SET charge_type = 'per_passenger', amount_pence = 2500, charged_when = 'after_trip', service_types = ARRAY['airport-pickup', 'airport-dropoff'],
       description = 'A chauffeur meets you at the terminal and helps with your bags. Charged per passenger after the journey.', updated_at = NOW()
 WHERE code = 'meet_and_greet' AND charge_type = 'fixed' AND amount_pence IN (2000, 2500);

INSERT INTO charge_rules (code, name, description, charge_type, amount_pence, service_types, mandatory, charged_when, airport_codes, sort_order) VALUES
  ('meet_and_greet', 'Meet and greet', 'A chauffeur meets you at the terminal and helps with your bags. Charged per passenger after the journey.', 'per_passenger', 2500, ARRAY['airport-pickup', 'airport-dropoff'], FALSE, 'after_trip', '{}', 20),
  ('windsor_suite', 'Windsor Suite', 'Heathrow''s private Windsor Suite: a quiet lounge with a private transfer to and from your aircraft. Charged per passenger after the journey.', 'per_passenger', 15000, ARRAY['airport-pickup', 'airport-dropoff'], FALSE, 'after_trip', ARRAY['LHR'], 25)
ON CONFLICT (code) DO NOTHING;

-- VAT on services: shown separately, like every other charge.
UPDATE business_settings SET value = jsonb_set(value, '{taxable,service}', 'true'::jsonb, true) WHERE key = 'vat' AND NOT (value->'taxable' ? 'service');
