import { JobServiceStatus, AssignmentStatus } from './dispatch';

export interface ChauffeurJobItem {
  id: string; // job_id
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
  assignment_status: AssignmentStatus;
  passenger_name: string;
  passenger_phone: string;
  airport_details?: Record<string, any> | null;
  notes?: string | null;
  vehicle_registration?: string;
  vehicle_model?: string;
}

export interface ServiceEventRecord {
  id: string;
  job_id: string;
  chauffeur_id: string;
  event_type: string;
  occurred_at: string;
  received_at: string;
  location_lat?: number | null;
  location_lng?: number | null;
  notes?: string | null;
}

export interface VehicleCheckInput {
  vehicle_id: string;
  exterior_clean: boolean;
  interior_clean: boolean;
  fuel_battery_ok: boolean;
  tires_condition_ok: boolean;
  fluids_ok: boolean;
  amenities_stocked: boolean;
  first_aid_kit_present: boolean;
  odometer_reading?: number;
  notes?: string;
}

export interface DefectReportInput {
  vehicle_id: string;
  severity: 'minor' | 'major' | 'critical';
  description: string;
}

export interface ExpenseInput {
  job_id: string;
  category: 'parking' | 'toll' | 'congestion_charge' | 'airport_dropoff' | 'other';
  amount_pence: number;
  receipt_reference?: string;
}
