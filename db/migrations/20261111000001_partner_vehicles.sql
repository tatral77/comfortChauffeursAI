-- Partner vehicles: who submitted a vehicle, and the staff decision on it.
ALTER TABLE provider_resource_links ADD COLUMN IF NOT EXISTS review_note TEXT NULL;
ALTER TABLE provider_resource_links ADD COLUMN IF NOT EXISTS reviewed_by UUID NULL REFERENCES profiles(id);
ALTER TABLE provider_resource_links ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ NULL;
ALTER TABLE provider_resource_links ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ NULL;

-- The owning provider and the partner-chosen type for a vehicle (the site category is also kept through marketing_vehicle_id).
ALTER TABLE physical_vehicles ADD COLUMN IF NOT EXISTS provider_id UUID NULL REFERENCES providers(id) ON DELETE SET NULL;
ALTER TABLE physical_vehicles ADD COLUMN IF NOT EXISTS submitted_by UUID NULL REFERENCES profiles(id);
CREATE INDEX IF NOT EXISTS idx_physical_vehicles_provider ON physical_vehicles(provider_id);
