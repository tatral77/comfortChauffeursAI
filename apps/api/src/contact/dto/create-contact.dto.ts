import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsOptional,
  IsBoolean,
  MaxLength
} from 'class-validator';

export class CreateContactDto {
  @IsString()
  @IsNotEmpty({ message: 'Name is required' })
  @MaxLength(120, { message: 'Name cannot exceed 120 characters' })
  name: string;

  @IsEmail({}, { message: 'Valid email address is required' })
  @MaxLength(255)
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Subject cannot exceed 200 characters' })
  subject?: string;

  @IsString()
  @IsNotEmpty({ message: 'Message is required' })
  @MaxLength(10000, { message: 'Message cannot exceed 10,000 characters' })
  message: string;

  @IsBoolean({ message: 'Privacy policy must be acknowledged' })
  privacyAccepted: boolean;

  @IsOptional()
  @IsString()
  honeypot?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  captchaToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  captchaAnswer?: string;
}
