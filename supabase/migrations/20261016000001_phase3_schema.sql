-- Comfort Chauffeurs: Phase 3 Schema Migration
-- Company Chauffeurs, Physical Vehicles, Concurrency-Safe Reservations, Dispatch Workspace, Chauffeur Portal

-- 1. PHYSICAL VEHICLES TABLE
CREATE TABLE IF NOT EXISTS physical_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  marketing_vehicle_id UUID NULL REFERENCES vehicles(id),
  registration_plate VARCHAR(20) UNIQUE NOT NULL,
  make VARCHAR(100) NOT NULL,
  model VARCHAR(100) NOT NULL,
  year INTEGER NOT NULL,
  colour VARCHAR(50) NOT NULL,
  seating_capacity INTEGER NOT NULL, -- Excluding chauffeur
  large_luggage_capacity INTEGER NOT NULL DEFAULT 2,
  cabin_luggage_capacity INTEGER NOT NULL DEFAULT 2,
  operating_status VARCHAR(50) NOT NULL DEFAULT 'active', -- active, maintenance, inactive, decommissioned
  ownership_type VARCHAR(50) NOT NULL DEFAULT 'owned', -- owned, leased
  amenities JSONB NOT NULL DEFAULT '["Complimentary Wi-Fi", "Chilled Bottled Water", "Device Chargers", "Pristine Leather Interior"]'::jsonb,
  mot_expiry_date DATE NOT NULL,
  insurance_expiry_date DATE NOT NULL,
  phv_licence_expiry_date DATE NOT NULL,
  phv_licence_number VARCHAR(100) NOT NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_physical_vehicles_status ON physical_vehicles(operating_status);
CREATE INDEX IF NOT EXISTS idx_physical_vehicles_reg ON physical_vehicles(registration_plate);

-- 2. COMPANY CHAUFFEURS TABLE
CREATE TABLE IF NOT EXISTS chauffeurs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  callsign VARCHAR(50) UNIQUE NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phv_driver_licence_number VARCHAR(100) NOT NULL,
  phv_driver_licence_expiry DATE NOT NULL,
  dvla_driving_licence_number VARCHAR(100) NOT NULL,
  dvla_driving_licence_expiry DATE NOT NULL,
  dbs_check_expiry DATE NOT NULL,
  medical_check_expiry DATE NOT NULL,
  capabilities JSONB NOT NULL DEFAULT '["vip", "airport_transfers", "city_tours"]'::jsonb,
  employment_status VARCHAR(50) NOT NULL DEFAULT 'active', -- active, on_leave, suspended, inactive
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chauffeurs_user_id ON chauffeurs(user_id);
CREATE INDEX IF NOT EXISTS idx_chauffeurs_callsign ON chauffeurs(callsign);
CREATE INDEX IF NOT EXISTS idx_chauffeurs_status ON chauffeurs(employment_status);

-- 3. CHAUFFEUR SHIFTS TABLE
CREATE TABLE IF NOT EXISTS shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL, -- 0=Sunday ... 6=Saturday
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shifts_chauffeur ON shifts(chauffeur_id, day_of_week);

-- 4. LEAVE REQUESTS TABLE
CREATE TABLE IF NOT EXISTS leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, approved, rejected
  reviewed_by UUID NULL REFERENCES profiles(id),
  reviewed_at TIMESTAMPTZ NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_chauffeur ON leave_requests(chauffeur_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests(status);

-- 5. RESOURCE BLOCKS TABLE (Maintenance, Leave, Inspections)
CREATE TABLE IF NOT EXISTS resource_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type VARCHAR(20) NOT NULL, -- 'vehicle', 'chauffeur'
  resource_id UUID NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  block_type VARCHAR(50) NOT NULL, -- 'maintenance', 'leave', 'inspection', 'breakdown', 'other'
  reason TEXT NOT NULL,
  created_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resource_blocks_lookup ON resource_blocks(resource_type, resource_id, start_time, end_time);

-- 6. RESOURCE RESERVATIONS TABLE (Concurrency-Safe Occupied Intervals)
CREATE TABLE IF NOT EXISTS resource_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type VARCHAR(20) NOT NULL, -- 'vehicle', 'chauffeur'
  resource_id UUID NOT NULL,
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL, -- includes buffer_before
  end_time TIMESTAMPTZ NOT NULL,   -- includes buffer_after
  buffer_before_minutes INTEGER NOT NULL DEFAULT 45,
  buffer_after_minutes INTEGER NOT NULL DEFAULT 45,
  status VARCHAR(50) NOT NULL DEFAULT 'committed', -- hold, committed, released
  expires_at TIMESTAMPTZ NULL, -- for holds
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_resource_reservations_lookup 
ON resource_reservations(resource_type, resource_id, status, start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_resource_reservations_job ON resource_reservations(job_id);

-- 7. ASSIGNMENTS TABLE
CREATE TABLE IF NOT EXISTS assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES physical_vehicles(id),
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  status VARCHAR(50) NOT NULL DEFAULT 'assigned', -- assigned, acknowledged, released
  assigned_by UUID NULL REFERENCES profiles(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ NULL,
  released_at TIMESTAMPTZ NULL,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_id, status) -- at most one active assignment per status
);

CREATE INDEX IF NOT EXISTS idx_assignments_job ON assignments(job_id);
CREATE INDEX IF NOT EXISTS idx_assignments_chauffeur ON assignments(chauffeur_id);
CREATE INDEX IF NOT EXISTS idx_assignments_vehicle ON assignments(vehicle_id);

-- 8. ASSIGNMENT HISTORY TABLE
CREATE TABLE IF NOT EXISTS assignment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  action VARCHAR(50) NOT NULL, -- assigned, reassigned, released
  previous_vehicle_id UUID NULL REFERENCES physical_vehicles(id),
  previous_chauffeur_id UUID NULL REFERENCES chauffeurs(id),
  new_vehicle_id UUID NULL REFERENCES physical_vehicles(id),
  new_chauffeur_id UUID NULL REFERENCES chauffeurs(id),
  reason TEXT NULL,
  actor_id UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignment_history_job ON assignment_history(job_id, created_at DESC);

-- 9. VEHICLE CHECKS (Pre-Service Checklist)
CREATE TABLE IF NOT EXISTS vehicle_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES physical_vehicles(id),
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  check_date DATE NOT NULL DEFAULT CURRENT_DATE,
  exterior_clean BOOLEAN NOT NULL DEFAULT true,
  interior_clean BOOLEAN NOT NULL DEFAULT true,
  fuel_battery_ok BOOLEAN NOT NULL DEFAULT true,
  tires_condition_ok BOOLEAN NOT NULL DEFAULT true,
  fluids_ok BOOLEAN NOT NULL DEFAULT true,
  amenities_stocked BOOLEAN NOT NULL DEFAULT true,
  first_aid_kit_present BOOLEAN NOT NULL DEFAULT true,
  odometer_reading INTEGER NULL,
  passed BOOLEAN NOT NULL DEFAULT true,
  notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_checks_vehicle ON vehicle_checks(vehicle_id, check_date DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_checks_chauffeur ON vehicle_checks(chauffeur_id, check_date DESC);

-- 10. DEFECT REPORTS
CREATE TABLE IF NOT EXISTS defect_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES physical_vehicles(id),
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  severity VARCHAR(50) NOT NULL, -- 'minor', 'major', 'critical'
  description TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'reported', -- 'reported', 'under_review', 'resolved'
  action_taken TEXT NULL,
  resolved_by UUID NULL REFERENCES profiles(id),
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_defect_reports_vehicle ON defect_reports(vehicle_id, status);

-- 11. SERVICE EVENTS (Job Execution Milestones)
CREATE TABLE IF NOT EXISTS service_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  event_type VARCHAR(50) NOT NULL, -- acknowledged, en_route, arrived, passenger_onboard, in_progress, completed, no_show, incident
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  location_lat NUMERIC(10, 7) NULL,
  location_lng NUMERIC(10, 7) NULL,
  notes TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_events_job ON service_events(job_id, occurred_at ASC);

-- 12. INCIDENTS TABLE
CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  incident_type VARCHAR(50) NOT NULL, -- traffic_delay, mechanical_issue, passenger_issue, route_deviation, accident, other
  severity VARCHAR(50) NOT NULL DEFAULT 'medium', -- low, medium, high, critical
  description TEXT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'open', -- open, investigating, resolved
  resolution_notes TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_job ON incidents(job_id);

-- 13. APPROVED EXPENSES TABLE
CREATE TABLE IF NOT EXISTS approved_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  chauffeur_id UUID NOT NULL REFERENCES chauffeurs(id),
  category VARCHAR(50) NOT NULL, -- parking, toll, congestion_charge, airport_dropoff, other
  amount_pence INTEGER NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'GBP',
  receipt_reference VARCHAR(100) NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'submitted', -- submitted, approved, rejected
  approved_by UUID NULL REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_approved_expenses_job ON approved_expenses(job_id);

-- 14. OPERATIONAL TASKS (Escalations & Reminders)
CREATE TABLE IF NOT EXISTS operational_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_type VARCHAR(50) NOT NULL, -- unassigned_job_warning, unassigned_job_critical, defect_reported, incident_reported, no_show_review
  reference_id UUID NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  deadline_at TIMESTAMPTZ NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'open', -- open, in_progress, resolved
  assigned_to UUID NULL REFERENCES profiles(id),
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operational_tasks_status ON operational_tasks(status, deadline_at ASC);

-- 15. EXTEND BOOKING_JOBS WITH DISPATCH COLUMNS
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'service_status'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN service_status VARCHAR(50) NOT NULL DEFAULT 'planned';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'assigned_chauffeur_id'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN assigned_chauffeur_id UUID NULL REFERENCES chauffeurs(id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'assigned_vehicle_id'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN assigned_vehicle_id UUID NULL REFERENCES physical_vehicles(id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'booking_jobs' AND column_name = 'assigned_status'
  ) THEN
    ALTER TABLE booking_jobs ADD COLUMN assigned_status VARCHAR(50) NOT NULL DEFAULT 'unassigned';
  END IF;
END $$;
