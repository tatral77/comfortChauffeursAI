-- Smooth the per-mile bands: one steady rate per vehicle, chosen so the 40-mile fare is unchanged.
-- Inserts a new dated rate row (history is kept); admins can still edit any band under Pricing.
INSERT INTO vehicle_rates (vehicle_id, effective_from, booking_fee_pence, band1_pence, band2_pence, band3_pence, band4_pence, band5_pence, hourly_rate_pence, minimum_hours)
SELECT c.vehicle_id, (NOW() AT TIME ZONE 'Europe/London')::date, c.booking_fee_pence, s.r, s.r, s.r, s.r, s.r, c.hourly_rate_pence, c.minimum_hours
  FROM (
    SELECT DISTINCT ON (vehicle_id) * FROM vehicle_rates
     WHERE effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date
     ORDER BY vehicle_id, effective_from DESC, created_at DESC
  ) c
  CROSS JOIN LATERAL (
    SELECT ROUND((17*c.band1_pence + 12*c.band2_pence + 6*c.band3_pence + 5*c.band4_pence) / 40.0)::int AS r
  ) s;
