-- Airport services (Windsor Suite, meet and greet, buggy, porter) with a price list per airport.
-- A service is offered at an airport only when it has a rate there. A rate is dated (history is kept) and uses one pricing model:
--   fixed            one price for the booking
--   per_unit         a price for each unit the customer chooses (porters)
--   per_passenger    a price for each passenger
--   base_plus_extra  a base price for the first N passengers, then an amount for each extra passenger
--   bands            one price for the whole group, by group size (Windsor Suite)
--   none             not offered from that date
-- vat_included says whether the figures include VAT. Services are charged after the journey.

ALTER TABLE charge_rules
  ADD COLUMN IF NOT EXISTS is_service BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS unit_label VARCHAR(20) NULL,
  ADD COLUMN IF NOT EXISTS max_quantity INTEGER NOT NULL DEFAULT 1 CHECK (max_quantity BETWEEN 1 AND 50);

CREATE TABLE IF NOT EXISTS service_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  charge_id UUID NOT NULL REFERENCES charge_rules(id) ON DELETE CASCADE,
  airport_code VARCHAR(4) NOT NULL,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  model VARCHAR(20) NOT NULL CHECK (model IN ('fixed', 'per_unit', 'per_passenger', 'base_plus_extra', 'bands', 'none')),
  vat_included BOOLEAN NOT NULL DEFAULT FALSE,
  params JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_service_rates_lookup ON service_rates (charge_id, airport_code, effective_from DESC);
ALTER TABLE service_rates ENABLE ROW LEVEL SECURITY;

-- The services.
UPDATE charge_rules SET is_service = TRUE, charged_when = 'after_trip', updated_at = NOW() WHERE code IN ('meet_and_greet', 'windsor_suite');

INSERT INTO charge_rules (code, name, description, charge_type, amount_pence, service_types, mandatory, charged_when, is_service, unit_label, max_quantity, sort_order) VALUES
  ('buggy', 'Buggy', 'A buggy to take you through the terminal. Charged after the journey.', 'fixed', 0, ARRAY['airport-pickup', 'airport-dropoff'], FALSE, 'after_trip', TRUE, NULL, 1, 30),
  ('porter', 'Porter', 'A porter to carry your luggage. Charged for each porter after the journey.', 'per_unit', 0, ARRAY['airport-pickup', 'airport-dropoff'], FALSE, 'after_trip', TRUE, 'porter', 10, 35)
ON CONFLICT (code) DO NOTHING;

-- Heathrow rates (the office adds other airports in Admin > Pricing).
INSERT INTO service_rates (charge_id, airport_code, effective_from, model, vat_included, params)
SELECT c.id, 'LHR', DATE '2026-06-01', r.model, r.vat_included, r.params::jsonb
FROM (VALUES
  ('meet_and_greet', 'base_plus_extra', FALSE, '{"basePence": 15000, "includedPassengers": 3, "extraPence": 3500}'),
  ('windsor_suite', 'bands', TRUE, '{"bands": [{"from": 1, "to": 3, "pence": 406021}, {"from": 4, "to": 6, "pence": 516696}, {"from": 7, "to": 9, "pence": 627370}, {"from": 10, "to": 12, "pence": 738045}]}'),
  ('buggy', 'fixed', FALSE, '{"pence": 5000}'),
  ('porter', 'per_unit', FALSE, '{"pence": 6000}')
) AS r(code, model, vat_included, params)
JOIN charge_rules c ON c.code = r.code
WHERE NOT EXISTS (SELECT 1 FROM service_rates s WHERE s.charge_id = c.id AND s.airport_code = 'LHR');
