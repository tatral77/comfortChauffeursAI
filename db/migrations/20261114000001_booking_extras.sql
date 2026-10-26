-- Optional extras the customer chooses when booking: child seats (any booking) and airport parking (airport transfers).
-- Meet and greet is already kept in booking_jobs.airport_details.
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS child_seats SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS airport_parking BOOLEAN NOT NULL DEFAULT FALSE;
DO $$ BEGIN
  ALTER TABLE booking_jobs ADD CONSTRAINT booking_jobs_child_seats_range CHECK (child_seats BETWEEN 0 AND 2);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- A vehicle with no passenger-seat number cannot enforce a seat limit. Fill any gaps from the published label
-- ("4 Seats" includes the chauffeur, so 3 passengers); staff can correct the number in Fleet > Vehicle listings.
UPDATE vehicles
   SET verified_passenger_capacity = GREATEST(1, (substring(published_seat_label FROM '[0-9]+'))::int - 1)
 WHERE verified_passenger_capacity IS NULL AND published_seat_label ~ '[0-9]';
