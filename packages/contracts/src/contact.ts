export interface CreateContactEnquiryDto {
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
  privacyAccepted: boolean;
  honeypot?: string;
}

export interface ContactEnquiryResponseDto {
  reference: string;
  status: 'received';
  message: string;
  submittedAt: string;
}
