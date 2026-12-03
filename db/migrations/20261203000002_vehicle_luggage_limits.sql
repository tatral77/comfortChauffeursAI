-- The most luggage a vehicle takes, set per vehicle in Admin > Fleet. A booking cannot ask for more. NULL means no limit is set.
ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS max_large_suitcases INTEGER NULL CHECK (max_large_suitcases IS NULL OR max_large_suitcases >= 0),
  ADD COLUMN IF NOT EXISTS max_cabin_bags INTEGER NULL CHECK (max_cabin_bags IS NULL OR max_cabin_bags >= 0);

-- Starting values taken from each vehicle's existing luggage rules text. The office can change them in Admin > Fleet.
UPDATE vehicles SET max_large_suitcases = 2, max_cabin_bags = 3 WHERE slug = 'mercedes-benz-s-class-580-e' AND max_large_suitcases IS NULL;
UPDATE vehicles SET max_large_suitcases = 2, max_cabin_bags = 2 WHERE slug = 'mercedes-benz-e-class' AND max_large_suitcases IS NULL;
UPDATE vehicles SET max_large_suitcases = 2, max_cabin_bags = 2 WHERE slug = 'mercedes-benz-s-class-350' AND max_large_suitcases IS NULL;
UPDATE vehicles SET max_large_suitcases = 5 WHERE slug = 'mercedes-benz-v-class' AND max_large_suitcases IS NULL;
