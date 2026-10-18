export type PhysicalVehicleStatus = 'active' | 'maintenance' | 'inactive' | 'decommissioned';
export type ChauffeurStatus = 'active' | 'on_leave' | 'suspended' | 'inactive';
export type AssignmentStatus = 'unassigned' | 'offer_pending' | 'assigned' | 'acknowledged' | 'released';
export type JobServiceStatus = 'planned' | 'en_route' | 'arrived' | 'passenger_onboard' | 'in_progress' | 'completed' | 'cancelled' | 'no_show' | 'failed';

export interface PhysicalVehicle {
  id: string;
  marketing_vehicle_id?: string | null;
  registration_plate: string;
  make: string;
  model: string;
  year: number;
  colour: string;
  seating_capacity: number;
  large_luggage_capacity: number;
  cabin_luggage_capacity: number;
  operating_status: PhysicalVehicleStatus;
  ownership_type: string;
  amenities: string[];
  mot_expiry_date: string;
  insurance_expiry_date: string;
  phv_licence_expiry_date: string;
  phv_licence_number: string;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ChauffeurSummary {
  id: string;
  user_id: string;
  callsign: string;
  full_name: string;
  phone: string;
  email: string;
  phv_driver_licence_number: string;
  phv_driver_licence_expiry: string;
  dvla_driving_licence_number: string;
  dvla_driving_licence_expiry: string;
  dbs_check_expiry: string;
  medical_check_expiry: string;
  capabilities: string[];
  employment_status: ChauffeurStatus;
  created_at?: string;
}

export interface AssignmentRecord {
  id: string;
  job_id: string;
  vehicle_id: string;
  chauffeur_id: string;
  status: AssignmentStatus;
  assigned_by?: string | null;
  assigned_at: string;
  acknowledged_at?: string | null;
  released_at?: string | null;
  notes?: string | null;
}

export interface DispatchTimelineItem {
  id: string;
  job_id: string;
  booking_reference: string;
  service_type: string;
  pickup_address: string;
  dropoff_address: string;
  pickup_at: string;
  requested_dropoff_at: string;
  passengers: number;
  large_suitcases: number;
  cabin_bags: number;
  service_status: JobServiceStatus;
  assigned_status: AssignmentStatus;
  vehicle?: PhysicalVehicle | null;
  chauffeur?: ChauffeurSummary | null;
  reservation_start?: string;
  reservation_end?: string;
}

export interface DispatchOverviewResponse {
  unassigned_jobs: DispatchTimelineItem[];
  timeline_jobs: DispatchTimelineItem[];
  vehicles: PhysicalVehicle[];
  chauffeurs: ChauffeurSummary[];
  escalation_tasks: Array<{
    id: string;
    task_type: string;
    title: string;
    description: string;
    deadline_at?: string | null;
    status: string;
  }>;
}

export interface AssignJobRequest {
  job_id: string;
  vehicle_id: string;
  chauffeur_id: string;
  buffer_before_minutes?: number;
  buffer_after_minutes?: number;
  notes?: string;
}

export interface ReassignJobRequest {
  new_vehicle_id: string;
  new_chauffeur_id: string;
  reason: string;
}
