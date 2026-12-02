export interface CreateContactEnquiryDto {
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
  privacyAccepted: boolean;
  honeypot?: string;
  /** Token and characters from GET /api/v1/contact-enquiries/captcha. */
  captchaToken?: string;
  captchaAnswer?: string;
}

export interface ContactEnquiryResponseDto {
  reference: string;
  status: 'received';
  message: string;
  submittedAt: string;
}
