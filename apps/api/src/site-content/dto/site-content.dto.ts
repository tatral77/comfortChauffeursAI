import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { TESTIMONIAL_SOURCES } from '@comfort-chauffeurs/contracts';

/** Create or update a review. Every field is optional here; create requires authorName and body. */
export class TestimonialDto {
  @IsOptional() @IsString() @MaxLength(120) authorName?: string;
  @IsOptional() @IsString() @MaxLength(120) authorDetail?: string | null;
  @IsOptional() @IsString() @MaxLength(1000) body?: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number | null;
  @IsOptional() @IsIn([...TESTIMONIAL_SOURCES]) source?: string;
  @IsOptional() @Matches(/^https:\/\/\S+$/, { message: 'sourceUrl must be an https link' }) @MaxLength(300) sourceUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(50) serviceType?: string | null;
  @IsOptional() @IsBoolean() consentConfirmed?: boolean;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

export class SiteStatDto {
  @IsOptional() @IsString() @MaxLength(80) label?: string;
  @IsOptional() @IsString() @MaxLength(40) value?: string;
  @IsOptional() @IsString() @MaxLength(160) note?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

export class TeamMemberDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(120) roleTitle?: string | null;
  @IsOptional() @IsString() @MaxLength(1000) bio?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

export class SiteValueDto {
  @IsOptional() @IsString() @MaxLength(80) title?: string;
  @IsOptional() @IsString() @MaxLength(400) body?: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sortOrder?: number;
}

/** Edit a gallery photo's details (the picture itself is set when it is added). */
export class GalleryItemDto {
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsString() @MaxLength(160) title?: string;
  @IsOptional() @IsString() @MaxLength(300) altText?: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(100000) sortOrder?: number;
}
