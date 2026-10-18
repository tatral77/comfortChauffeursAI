export interface RequestClaimTokenDto {
  publicReference: string;
}

export interface VerifyClaimTokenDto {
  publicReference: string;
  token: string;
}

export interface ClaimTokenResponseDto {
  success: boolean;
  message: string;
}
