-- Fleet management: full website listing fields, a vehicle image gallery with a primary image,
-- and the admin-only records kept for each physical vehicle (MOT, tax, insurance, servicing, finance).

-- 1. Website listing (vehicles) ------------------------------------------------------------------
ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS best_for JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS seo_title VARCHAR(255) NULL,
  ADD COLUMN IF NOT EXISTS seo_description VARCHAR(500) NULL;

-- Use cases that used to be hard-coded on the detail page.
UPDATE vehicles SET best_for = '["Group travel","Family outings","Business trips","Corporate events","Airport transfers"]'::jsonb
  WHERE best_for = '[]'::jsonb AND slug LIKE '%v-class%';
UPDATE vehicles SET best_for = '["Business trips","Airport transfers","Premium everyday travel"]'::jsonb
  WHERE best_for = '[]'::jsonb AND slug LIKE '%e-class%';
UPDATE vehicles SET best_for = '["Business transfers","Special occasions","Premium travel"]'::jsonb
  WHERE best_for = '[]'::jsonb;

-- 2. Image gallery -------------------------------------------------------------------------------
-- An image is either an uploaded object (storage_key) or a static file shipped with the website (static_path).
CREATE TABLE IF NOT EXISTS vehicle_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  storage_key VARCHAR(255) NULL,
  static_path VARCHAR(255) NULL,
  mime_type VARCHAR(50) NULL,
  size_bytes INTEGER NULL,
  alt_text VARCHAR(255) NOT NULL DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT vehicle_images_source CHECK (storage_key IS NOT NULL OR static_path IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_vehicle_images_vehicle ON vehicle_images(vehicle_id, sort_order);
-- At most one primary image per vehicle.
CREATE UNIQUE INDEX IF NOT EXISTS uq_vehicle_images_primary ON vehicle_images(vehicle_id) WHERE is_primary;

-- Existing listings keep their current picture as the primary gallery image.
INSERT INTO vehicle_images (vehicle_id, static_path, alt_text, is_primary, sort_order)
SELECT v.id, v.public_image_path, v.display_name, true, 0
FROM vehicles v
WHERE v.public_image_path IS NOT NULL AND v.public_image_path <> ''
  AND NOT EXISTS (SELECT 1 FROM vehicle_images i WHERE i.vehicle_id = v.id);

-- 3. Admin-only records on each physical vehicle ---------------------------------------------------
ALTER TABLE physical_vehicles
  ADD COLUMN IF NOT EXISTS vin VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS fuel_type VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS transmission VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS odometer_miles INTEGER NULL,
  ADD COLUMN IF NOT EXISTS ulez_compliant BOOLEAN NULL,
  ADD COLUMN IF NOT EXISTS mot_last_test_date DATE NULL,
  ADD COLUMN IF NOT EXISTS mot_certificate_number VARCHAR(50) NULL,
  ADD COLUMN IF NOT EXISTS road_tax_expiry_date DATE NULL,
  ADD COLUMN IF NOT EXISTS insurance_provider VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS insurance_policy_number VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS last_service_date DATE NULL,
  ADD COLUMN IF NOT EXISTS next_service_due_date DATE NULL,
  ADD COLUMN IF NOT EXISTS next_service_due_miles INTEGER NULL,
  ADD COLUMN IF NOT EXISTS purchase_date DATE NULL,
  ADD COLUMN IF NOT EXISTS purchase_price_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS finance_provider VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS finance_monthly_pence INTEGER NULL,
  ADD COLUMN IF NOT EXISTS finance_end_date DATE NULL;
