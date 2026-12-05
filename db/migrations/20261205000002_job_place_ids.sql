-- Keep the places the customer picked from address suggestions, so an extra vehicle on the same journey is priced on the exact places.
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS pickup_place_id VARCHAR(300) NULL;
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS dropoff_place_id VARCHAR(300) NULL;
ALTER TABLE booking_jobs ADD COLUMN IF NOT EXISTS return_place_id VARCHAR(300) NULL;
