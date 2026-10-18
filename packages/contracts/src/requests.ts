export interface CreateChangeRequestDto {
  bookingId: string;
  requestType: 'schedule_time' | 'pickup_location' | 'dropoff_location' | 'vehicle_class' | 'passengers' | 'other';
  details: string;
}

export interface ChangeRequestDto {
  id: string;
  bookingId: string;
  requestType: string;
  details: string;
  status: 'pending' | 'approved' | 'rejected';
  staffNotes?: string;
  createdAt: string;
}

export interface CreateCancellationRequestDto {
  bookingId: string;
  reason: string;
}

export interface CancellationRequestDto {
  id: string;
  bookingId: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  cancellationFeePence: number;
  staffNotes?: string;
  createdAt: string;
}
