export interface BookingMessageDto {
  id: string;
  bookingId: string;
  senderName: string;
  message: string;
  visibility: 'customer' | 'internal';
  createdAt: string;
}

export interface SendBookingMessageDto {
  message: string;
  visibility?: 'customer' | 'internal';
}
