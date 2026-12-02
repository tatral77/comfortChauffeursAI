import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';

// Password policy: length matters more than composition (NIST 800-63B); cap prevents hash-DoS.
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 128;

export class LoginRequestDto {
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_MAX)
  password: string;
}

export class RegisterRequestDto {
  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  password: string;

  @IsString()
  @Length(2, 120)
  fullName: string;

  @IsOptional()
  @IsString()
  @Matches(/^[+0-9()\-\s]{6,30}$/, { message: 'phone must be a valid phone number' })
  phone?: string;
}

export class RefreshRequestDto {
  @IsString()
  @Length(20, 200)
  refreshToken: string;
}

export class TokenRequestDto {
  @IsString()
  @Length(20, 200)
  token: string;
}

export class EmailRequestDto {
  @IsEmail()
  @MaxLength(255)
  email: string;
}

export class ResetPasswordRequestDto {
  @IsString()
  @Length(20, 200)
  token: string;

  @IsString()
  @MinLength(PASSWORD_MIN)
  @MaxLength(PASSWORD_MAX)
  password: string;
}
