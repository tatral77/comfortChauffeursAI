export type UserRole =
  | 'admin'
  | 'operations'
  | 'dispatcher'
  | 'finance'
  | 'customer_support'
  | 'content_editor'
  | 'customer'
  | 'company_chauffeur'
  | 'external_chauffeur'
  | 'partner_company_coordinator'
  | 'partner_company_finance'
  | 'partner_company_driver'
  | 'partner_applicant';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  roles: UserRole[];
  capabilities?: string[];
  status: 'active' | 'suspended' | 'unverified';
  createdAt: string;
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface RegisterDto {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}

export interface RefreshTokenDto {
  refreshToken?: string;
}

export interface RegisterDeviceDto {
  deviceToken: string;
  platform: 'ios' | 'android' | 'web';
  deviceModel?: string;
}

export interface AuthResponseDto {
  user: UserProfile;
  token: string;
  /** Opaque, rotating, single-use refresh token. Only returned by login/register/refresh. */
  refreshToken?: string;
  expiresInSeconds: number;
}
