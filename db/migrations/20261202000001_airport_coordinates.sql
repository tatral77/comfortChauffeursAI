-- Exact map position of each airport (from Google Maps), stored with the address so distances, directions and maps can use it.
ALTER TABLE airports ADD COLUMN IF NOT EXISTS latitude NUMERIC(9,6) NULL;
ALTER TABLE airports ADD COLUMN IF NOT EXISTS longitude NUMERIC(9,6) NULL;
ALTER TABLE airports DROP CONSTRAINT IF EXISTS chk_airports_coordinates;
ALTER TABLE airports ADD CONSTRAINT chk_airports_coordinates CHECK (
  (latitude IS NULL AND longitude IS NULL) OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
);
